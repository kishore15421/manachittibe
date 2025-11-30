const prisma = require('../db/prisma');
const { parsePagination, buildOrderBy, buildSearchFilter } = require('../utils/query');
const { uploadImageToS3 } = require('../lib/s3');

const PAYMENT_METHODS = ['CASH', 'UPI_ID', 'UPI_NUMBER', 'SCANNER_IMAGE'];

function deriveStatus(amountPaid, amountDue) {
  if (amountPaid >= amountDue) return 'PAID';
  if (amountPaid > 0) return 'PARTIAL';
  return 'PENDING';
}

async function listGroupCollections(req, res) {
  const { groupId } = req.params;
  const { periodMonth, status } = req.query;
  const { page, pageSize, skip, take } = parsePagination(req.query);
  const orderBy = buildOrderBy(req.query, ['periodMonth', 'createdAt', 'status', 'amountPaid'], [
    { periodMonth: 'desc' },
    { createdAt: 'desc' },
  ]);
  const searchFilter = buildSearchFilter(req.query.search, [
    'periodMonth',
    'membership.user.displayName',
    'membership.user.email',
  ]);
  try {
    const group = await prisma.group.findUnique({
      where: { id: groupId },
    });
    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && group.tenantId !== req.user.tenantId) {
      if (req.user.role !== 'MEMBER') {
        return res.status(403).json({ message: 'Forbidden' });
      }
      const membership = await prisma.membership.findFirst({
        where: { groupId, userId: req.user.id, isActive: true },
      });
      if (!membership) {
        return res.status(403).json({ message: 'Forbidden' });
      }
    }

    const where = { groupId };
    if (req.user.role === 'MEMBER') {
      where.membership = { userId: req.user.id };
    }
    if (periodMonth) {
      where.periodMonth = periodMonth;
    }
    if (status) {
      where.status = status;
    }
    if (searchFilter) {
      where.OR = searchFilter.OR;
    }

    const [collections, total] = await Promise.all([
      prisma.collection.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          tenant: {
            select: { id: true, name: true },
          },
          group: {
            select: { id: true, name: true },
          },
          membership: {
            include: {
              tenant: { select: { id: true, name: true } },
              group: { select: { id: true, name: true } },
              user: { select: { id: true, displayName: true, email: true } },
            },
          },
        },
      }),
      prisma.collection.count({ where }),
    ]);

    const response = collections.map((collection) => ({
      id: collection.id,
      tenantId: collection.tenantId,
      tenant: collection.tenant,
      groupId: collection.groupId,
      group: collection.group,
      membershipId: collection.membershipId,
      membership: {
        id: collection.membership.id,
        tenantId: collection.membership.tenantId,
        tenant: collection.membership.tenant,
        groupId: collection.membership.groupId,
        group: collection.membership.group,
        userId: collection.membership.userId,
        user: collection.membership.user,
        joinMonth: collection.membership.joinMonth,
        isActive: collection.membership.isActive,
      },
      periodMonth: collection.periodMonth,
      amountDue: collection.amountDue,
      amountPaid: collection.amountPaid,
      status: collection.status,
      collectedAt: collection.collectedAt,
    }));

    return res.json({
      data: response,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error('List group collections error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function recordCollection(req, res) {
  const { groupId } = req.params;
  const { membershipId, periodMonth, amountPaid } = req.body || {};
  if (!membershipId || !periodMonth || typeof amountPaid !== 'number') {
    return res.status(400).json({ message: 'membershipId, periodMonth and amountPaid are required' });
  }
  try {
    const membership = await prisma.membership.findUnique({
      where: { id: membershipId },
      include: { group: true },
    });
    if (!membership || membership.groupId !== groupId) {
      return res.status(400).json({ message: 'Membership does not belong to group' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && membership.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const existing = await prisma.collection.findUnique({
      where: {
        membershipId_periodMonth: {
          membershipId,
          periodMonth,
        },
      },
    });

    const amountDue = membership.group.monthlyContribution;
    const status = deriveStatus(amountPaid, amountDue);
    const collection = await prisma.collection.upsert({
      where: {
        membershipId_periodMonth: {
          membershipId,
          periodMonth,
        },
      },
      create: {
        tenantId: membership.tenantId,
        groupId,
        membershipId,
        periodMonth,
        amountDue,
        amountPaid,
        status,
        collectedAt: amountPaid > 0 ? new Date() : null,
      },
      update: {
        amountPaid,
        status,
        collectedAt: amountPaid > 0 ? new Date() : null,
      },
    });

    const delta = amountPaid - (existing?.amountPaid || 0);
    if (delta !== 0) {
      await prisma.ledgerEntry.create({
        data: {
          tenantId: membership.tenantId,
          groupId,
          membershipId,
          type: 'COLLECTION',
          amount: delta,
          periodMonth,
        },
      });
    }

    return res.json(collection);
  } catch (error) {
    console.error('Record collection error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function listPaymentRequests(req, res) {
  const { groupId } = req.params;
  const { status, periodMonth } = req.query;
  const { page, pageSize, skip, take } = parsePagination(req.query);
  const orderBy = buildOrderBy(req.query, ['createdAt', 'periodMonth', 'status', 'amount'], { createdAt: 'desc' });

  try {
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      select: { id: true, tenantId: true, chitDate: true, monthlyContribution: true },
    });
    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    const where = { groupId };
    if (status) where.status = status;
    if (periodMonth) where.periodMonth = periodMonth;

    if (req.user.role === 'MEMBER') {
      const membership = await prisma.membership.findFirst({
        where: { groupId, userId: req.user.id, isActive: true },
        select: { id: true },
      });
      if (!membership) return res.status(403).json({ message: 'Forbidden' });
      where.membershipId = membership.id;
    } else if (req.user.role !== 'SUPER_ADMIN' && group.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const [requests, memberships, currentCollections] = await Promise.all([
      prisma.paymentRequest.findMany({
        where,
        orderBy,
        include: {
          membership: {
            include: {
              user: { select: { id: true, displayName: true, email: true, phone: true } },
              group: { select: { id: true, name: true } },
            },
          },
          createdBy: { select: { id: true, displayName: true, email: true } },
          reviewedBy: { select: { id: true, displayName: true, email: true } },
        },
      }),
      prisma.membership.findMany({
        where: { groupId, isActive: true },
        include: { user: { select: { id: true, displayName: true, email: true, phone: true } } },
      }),
      prisma.collection.findMany({
        where: {
          groupId,
          periodMonth: new Date().toISOString().slice(0, 7),
        },
        select: { membershipId: true, status: true, amountPaid: true, amountDue: true },
      }),
    ]);

    const paidMemberships = new Set(
      currentCollections
        .filter((c) => c.status === 'PAID' || c.amountPaid >= (c.amountDue || 0))
        .map((c) => c.membershipId)
    );

    const existingMap = new Map();
    requests.forEach((reqItem) => {
      existingMap.set(`${reqItem.membershipId}-${reqItem.periodMonth}`, true);
    });

    // Determine if due date has passed for current period
    let duePeriodMonth = new Date().toISOString().slice(0, 7);
    let shouldAddPending = false;
    if (group.chitDate) {
      const now = new Date();
      const template = new Date(group.chitDate);
      const dueDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        template.getDate(),
        template.getHours(),
        template.getMinutes(),
        template.getSeconds(),
        template.getMilliseconds()
      );
      if (now >= dueDate) {
        shouldAddPending = true;
        duePeriodMonth = now.toISOString().slice(0, 7);
      }
    }

    const syntheticPending = [];
    if (shouldAddPending) {
      memberships.forEach((m) => {
        if (paidMemberships.has(m.id)) return;
        const key = `${m.id}-${duePeriodMonth}`;
        if (!existingMap.has(key)) {
          syntheticPending.push({
            id: `pending-${m.id}-${duePeriodMonth}`,
            tenantId: group.tenantId,
            groupId,
            membershipId: m.id,
            periodMonth: duePeriodMonth,
            amount: group.monthlyContribution || 0,
            method: null,
            status: 'PENDING',
            utrNumber: null,
            remark: null,
            screenshotUrl: null,
            createdById: null,
            reviewedById: null,
            reviewedAt: null,
            rejectionReason: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            membership: {
              user: m.user,
              group: { id: groupId, name: m.group?.name || null },
            },
            createdBy: null,
            reviewedBy: null,
            _synthetic: true,
          });
        }
      });
    }

    let combined = [...requests, ...syntheticPending].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );
    if (status) {
      combined = combined.filter((r) => r.status === status);
    }
    const total = combined.length;
    const paged = combined.slice(skip, skip + take).map((reqItem) => ({
      ...reqItem,
      memberName: reqItem.membership?.user?.displayName || null,
    }));

    return res.json({
      data: paged,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error('List payment requests error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createPaymentRequest(req, res) {
  const { groupId } = req.params;
  const { membershipId, periodMonth, amount, method, utrNumber, remark } = req.body || {};
  const amountNum = Number(amount);
  const normalizedMethod = (method || '').toString().trim().toUpperCase();
  if (!membershipId || !periodMonth || !method || !Number.isFinite(amountNum)) {
    return res.status(400).json({ message: 'membershipId, periodMonth, method and amount are required' });
  }
  if (amountNum <= 0) {
    return res.status(400).json({ message: 'amount must be greater than zero' });
  }
  if (!PAYMENT_METHODS.includes(normalizedMethod)) {
    return res.status(400).json({ message: `method must be one of ${PAYMENT_METHODS.join(', ')}` });
  }

  try {
    const membership = await prisma.membership.findUnique({
      where: { id: membershipId },
      include: { group: true },
    });
    if (!membership || membership.groupId !== groupId) {
      return res.status(400).json({ message: 'Membership does not belong to group' });
    }

    if (req.user.role === 'MEMBER') {
      if (membership.userId !== req.user.id) {
        return res.status(403).json({ message: 'Forbidden' });
      }
    } else if (req.user.role !== 'SUPER_ADMIN' && membership.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    if (normalizedMethod === 'CASH' && membership.group.paymentCashEnabled === false) {
      return res.status(400).json({ message: 'Cash payments are disabled for this group' });
    }
    if (normalizedMethod === 'UPI_ID' && !membership.group.paymentUpiId) {
      return res.status(400).json({ message: 'UPI ID not configured for this group' });
    }
    if (normalizedMethod === 'UPI_NUMBER' && !membership.group.paymentUpiNumber) {
      return res.status(400).json({ message: 'UPI Number not configured for this group' });
    }
    if (normalizedMethod === 'SCANNER_IMAGE' && !membership.group.paymentScannerUrl) {
      return res.status(400).json({ message: 'Scanner image not configured for this group' });
    }

    if (normalizedMethod === 'CASH' && !remark) {
      return res.status(400).json({ message: 'remark is required for cash payments' });
    }
    if (normalizedMethod !== 'CASH' && !utrNumber) {
      return res.status(400).json({ message: 'utrNumber is required for UPI payments' });
    }

    const existingPending = await prisma.paymentRequest.findFirst({
      where: { membershipId, periodMonth, status: 'PENDING' },
    });
    if (existingPending) {
      return res.status(409).json({ message: 'A pending payment request already exists for this period' });
    }

    let screenshotUrl;
    if (req.file) {
      const upload = await uploadImageToS3(req.file, 'payments/screenshots');
      screenshotUrl = upload.url;
    }

    const paymentRequest = await prisma.paymentRequest.create({
      data: {
        tenantId: membership.tenantId,
        groupId,
        membershipId,
        periodMonth,
        amount: Math.round(amountNum),
        method: normalizedMethod,
        utrNumber: normalizedMethod === 'CASH' ? null : utrNumber,
        remark: remark || null,
        screenshotUrl: screenshotUrl || null,
        status: 'PENDING',
        createdById: req.user.id,
      },
      include: {
        membership: {
          include: {
            user: { select: { id: true, displayName: true, email: true, phone: true } },
            group: { select: { id: true, name: true } },
          },
        },
        createdBy: { select: { id: true, displayName: true, email: true } },
      },
    });

    return res.status(201).json(paymentRequest);
  } catch (error) {
    console.error('Create payment request error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function reviewPaymentRequest(req, res) {
  const { paymentRequestId } = req.params;
  const action = (req.body?.action || '').toString().trim().toUpperCase();
  const rejectionReason = req.body?.rejectionReason;

  if (!['APPROVE', 'REJECT'].includes(action)) {
    return res.status(400).json({ message: 'action must be APPROVE or REJECT' });
  }

  try {
    const paymentRequest = await prisma.paymentRequest.findUnique({
      where: { id: paymentRequestId },
      include: {
        membership: { include: { group: true } },
      },
    });
    if (!paymentRequest) {
      return res.status(404).json({ message: 'Payment request not found' });
    }
    if (paymentRequest.status !== 'PENDING') {
      return res.status(400).json({ message: 'Payment request already reviewed' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && paymentRequest.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    if (action === 'REJECT') {
      const rejected = await prisma.paymentRequest.update({
        where: { id: paymentRequestId },
        data: {
          status: 'REJECTED',
          reviewedAt: new Date(),
          reviewedById: req.user.id,
          rejectionReason: rejectionReason || null,
        },
        include: {
          membership: { include: { user: true, group: true } },
          createdBy: { select: { id: true, displayName: true, email: true } },
          reviewedBy: { select: { id: true, displayName: true, email: true } },
        },
      });
      return res.json(rejected);
    }

    const { membershipId, periodMonth, amount, tenantId, groupId } = paymentRequest;
    const amountDue = paymentRequest.membership.group.monthlyContribution;

    await prisma.$transaction(async (tx) => {
      const existingCollection = await tx.collection.findUnique({
        where: {
          membershipId_periodMonth: {
            membershipId,
            periodMonth,
          },
        },
      });
      const newAmountPaid = (existingCollection?.amountPaid || 0) + amount;
      const status = deriveStatus(newAmountPaid, amountDue);
      const collectedAt = newAmountPaid > 0 ? new Date() : null;

      await tx.collection.upsert({
        where: {
          membershipId_periodMonth: {
            membershipId,
            periodMonth,
          },
        },
        create: {
          tenantId,
          groupId,
          membershipId,
          periodMonth,
          amountDue,
          amountPaid: newAmountPaid,
          status,
          collectedAt,
        },
        update: {
          amountPaid: newAmountPaid,
          status,
          collectedAt,
        },
      });

      await tx.ledgerEntry.create({
        data: {
          tenantId,
          groupId,
          membershipId,
          type: 'COLLECTION',
          amount,
          periodMonth,
          note: `PaymentRequest:${paymentRequestId} ${paymentRequest.method}`,
        },
      });

      await tx.paymentRequest.update({
        where: { id: paymentRequestId },
        data: {
          status: 'APPROVED',
          reviewedAt: new Date(),
          reviewedById: req.user.id,
          rejectionReason: null,
        },
      });
    });

    const refreshed = await prisma.paymentRequest.findUnique({
      where: { id: paymentRequestId },
      include: {
        membership: {
          include: {
            user: { select: { id: true, displayName: true, email: true, phone: true } },
            group: { select: { id: true, name: true } },
          },
        },
        createdBy: { select: { id: true, displayName: true, email: true } },
        reviewedBy: { select: { id: true, displayName: true, email: true } },
      },
    });

    return res.json(refreshed);
  } catch (error) {
    console.error('Review payment request error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  listGroupCollections,
  recordCollection,
  listPaymentRequests,
  createPaymentRequest,
  reviewPaymentRequest,
};
