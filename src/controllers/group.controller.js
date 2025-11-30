const prisma = require('../db/prisma');
const { parsePagination, buildOrderBy, buildSearchFilter } = require('../utils/query');
const { uploadImageToS3 } = require('../lib/s3');

const parseBoolean = (value, defaultValue = false) => {
  if (value === undefined || value === null) return defaultValue;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lowered = value.toLowerCase();
    return lowered === 'true' || lowered === '1' || lowered === 'yes';
  }
  return Boolean(value);
};

const formatPaymentMethods = (group) => ({
  cashEnabled: group.paymentCashEnabled !== false,
  upiId: group.paymentUpiId || null,
  upiNumber: group.paymentUpiNumber || null,
  scannerImageUrl: group.paymentScannerUrl || null,
});

async function listGroups(req, res) {
  const { page, pageSize, skip, take } = parsePagination(req.query);
  const orderBy = buildOrderBy(req.query, ['name', 'createdAt', 'monthlyContribution', 'status'], {
    createdAt: 'desc',
  });
  const searchFilter = buildSearchFilter(req.query.search, ['name', 'code']);
  const status = req.query.status;
  const { role, tenantId, id: userId } = req.user;
  try {
    let where = {};
    if (role === 'SUPER_ADMIN') {
      if (req.query.tenantId) {
        where.tenantId = req.query.tenantId;
      }
    } else if (role === 'MEMBER') {
      where = {
        memberships: {
          some: { userId, isActive: true },
        },
      };
    } else {
      where.tenantId = tenantId;
    }

    if (status) {
      where.status = status;
    }
    if (searchFilter) {
      where.OR = searchFilter.OR;
    }

    const [groups, total] = await Promise.all([
      prisma.group.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          tenant: {
            select: {
              id: true,
              name: true,
              subscriptions: {
                select: { upToMembers: true },
                take: 1,
              },
            },
          },
          _count: {
            select: {
              memberships: { where: { isActive: true } },
              auctions: true,
            },
          },
        },
      }),
      prisma.group.count({ where }),
    ]);

    const data = groups.map((g) => ({
      ...g,
      memberCount: g._count.memberships,
      upToMembers:
        g.tenant && g.tenant.subscriptions && g.tenant.subscriptions[0]
          ? g.tenant.subscriptions[0].upToMembers
          : null,
    }));

    return res.json({
      data,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error('List groups error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createGroup(req, res) {
  const { role, tenantId } = req.user;
  const {
    tenantId: bodyTenantId,
    name,
    code,
    monthlyContribution,
    chitAmount,
    modelType,
    chitDate,
    paymentCashEnabled,
    paymentUpiId,
    paymentUpiNumber,
    contributionScheduleType,
    contributionDays,
  } = req.body || {};
  let photoUrl;
  if (req.file) {
    const upload = await uploadImageToS3(req.file, 'groups/photos');
    photoUrl = upload.url;
  }
  const monthlyContributionNum = Number(monthlyContribution);
  const chitAmountNum = Number(chitAmount);

  const targetTenantId = role === 'SUPER_ADMIN' ? bodyTenantId : tenantId;
  const missingFields = [];
  if (!targetTenantId) missingFields.push('tenantId');
  if (!name) missingFields.push('name');
  if (!modelType) missingFields.push('modelType');
  if (!monthlyContribution && monthlyContribution !== 0) missingFields.push('monthlyContribution');
  if (!chitAmount && chitAmount !== 0) missingFields.push('chitAmount');
  if (!chitDate) missingFields.push('chitDate');
  if (missingFields.length) {
    return res.status(400).json({ message: `Missing required fields: ${missingFields.join(', ')}` });
  }
  if (!Number.isFinite(monthlyContributionNum) || !Number.isFinite(chitAmountNum)) {
    return res.status(400).json({ message: 'monthlyContribution and chitAmount must be numbers' });
  }
  const chitDateObj = new Date(chitDate);
  if (Number.isNaN(chitDateObj.getTime())) {
    return res.status(400).json({ message: 'chitDate must be a valid date' });
  }

  try {
    const [subscription, currentGroupCount] = await Promise.all([
      prisma.subscription.findFirst({
        where: { tenantId: targetTenantId },
        select: { upToGroups: true },
      }),
      prisma.group.count({ where: { tenantId: targetTenantId } }),
    ]);
    if (subscription?.upToGroups && currentGroupCount >= subscription.upToGroups) {
      return res
        .status(400)
        .json({ message: `Group limit reached (${subscription.upToGroups}). Upgrade subscription.` });
    }

    const group = await prisma.group.create({
      data: {
        tenantId: targetTenantId,
        name,
        code: code || null,
        monthlyContribution: monthlyContributionNum,
        chitAmount: chitAmountNum,
        modelType,
        status: 'ACTIVE',
        photoUrl,
        chitDate: chitDateObj,
        paymentCashEnabled: parseBoolean(paymentCashEnabled, true),
        paymentUpiId: paymentUpiId ? paymentUpiId.trim() : null,
        paymentUpiNumber: paymentUpiNumber ? paymentUpiNumber.trim() : null,
      },
    });
    return res.status(201).json(group);
  } catch (error) {
    console.error('Create group error', error);
    return res.status(500).json({ message: error.message || 'Unexpected error' });
  }
}

async function getGroup(req, res) {
  const { id } = req.params;
  try {
    const group = await prisma.group.findUnique({
      where: { id },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
            subscriptions: {
              select: { upToMembers: true },
              take: 1,
            },
          },
        },
        _count: {
          select: {
            memberships: { where: { isActive: true } },
          },
        },
        auctions: {
          where: { status: 'OPEN' },
          select: { id: true },
        },
        collections: {
          where: { status: 'PENDING' },
          select: { id: true },
        },
      },
    });
    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }
    return res.json({
      group: {
        ...group,
        activeAuctionsCount: group.auctions.length,
        pendingCollectionsCount: group.collections.length,
        memberCount: group._count.memberships,
        upToMembers:
          group.tenant && group.tenant.subscriptions && group.tenant.subscriptions[0]
            ? group.tenant.subscriptions[0].upToMembers
            : null,
      },
    });
  } catch (error) {
    console.error('Get group error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateGroup(req, res) {
  const { id } = req.params;
  const data = {};
  ['name', 'code', 'status', 'photoUrl'].forEach((field) => {
    if (req.body[field] !== undefined) {
      data[field] = req.body[field];
    }
  });
  if (req.file) {
    const upload = await uploadImageToS3(req.file, 'groups/photos');
    data.photoUrl = upload.url;
  }
  if (req.body.monthlyContribution !== undefined) {
    const mc = Number(req.body.monthlyContribution);
    if (!Number.isFinite(mc)) {
      return res.status(400).json({ message: 'monthlyContribution must be a number' });
    }
    data.monthlyContribution = mc;
  }
  if (req.body.chitAmount !== undefined) {
    const ca = Number(req.body.chitAmount);
    if (!Number.isFinite(ca)) {
      return res.status(400).json({ message: 'chitAmount must be a number' });
    }
    data.chitAmount = ca;
  }
  if (req.body.chitDate !== undefined) {
    const cd = new Date(req.body.chitDate);
    if (Number.isNaN(cd.getTime())) {
      return res.status(400).json({ message: 'chitDate must be a valid date' });
    }
    data.chitDate = cd;
  }
  if (req.body.paymentCashEnabled !== undefined) {
    data.paymentCashEnabled = parseBoolean(req.body.paymentCashEnabled, true);
  }
  ['paymentUpiId', 'paymentUpiNumber'].forEach((field) => {
    if (req.body[field] !== undefined) {
      data[field] = req.body[field] ? req.body[field].toString().trim() : null;
    }
  });
  if (req.body.paymentScannerUrl !== undefined) {
    data.paymentScannerUrl = req.body.paymentScannerUrl ? req.body.paymentScannerUrl.toString().trim() : null;
  }

  try {
    const group = await prisma.group.update({
      where: { id },
      data,
    });
    return res.json(group);
  } catch (error) {
    console.error('Update group error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function closeGroup(req, res) {
  const { id } = req.params;
  try {
    const group = await prisma.group.update({
      where: { id },
      data: { status: 'CLOSED' },
    });
    return res.json(group);
  } catch (error) {
    console.error('Close group error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function addMemberToGroup(req, res) {
  const { id: groupId } = req.params;
  const { email, phone, memberId } = req.body || {};
  if (!email && !phone && !memberId) {
    return res.status(400).json({ message: 'memberId or email/phone is required to add member' });
  }
  try {
    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group) return res.status(404).json({ message: 'Group not found' });

    const user = await prisma.user.findFirst({
      where: {
        role: 'MEMBER',
        ...(memberId
          ? { id: memberId }
          : {
              OR: [
                email ? { email } : undefined,
                phone ? { phone } : undefined,
              ].filter(Boolean),
            }),
      },
    });
    if (!user) return res.status(404).json({ message: 'Member not found' });

    const existing = await prisma.membership.findFirst({
      where: { groupId, userId: user.id, isActive: true },
    });
    if (existing) {
      return res.status(200).json({ message: 'Member already in group', membershipId: existing.id });
    }

    const [subscription, activeCount] = await Promise.all([
      prisma.subscription.findFirst({
        where: { tenantId: group.tenantId },
        select: { upToMembers: true },
      }),
      prisma.membership.count({ where: { tenantId: group.tenantId, isActive: true } }),
    ]);
    if (subscription?.upToMembers && activeCount + 1 > subscription.upToMembers) {
      return res
        .status(400)
        .json({ message: `Member limit reached (${subscription.upToMembers}). Can't add more memberships.` });
    }

    const membership = await prisma.membership.create({
      data: {
        tenantId: group.tenantId,
        groupId,
        userId: user.id,
        joinMonth: new Date().toISOString().slice(0, 7),
        isActive: true,
      },
    });
    return res.status(201).json({ message: 'Member added to group', membershipId: membership.id });
  } catch (error) {
    console.error('Add member to group error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function removeMemberFromGroup(req, res) {
  const { id: groupId } = req.params;
  const { email, phone, memberId } = req.body || {};
  if (!email && !phone && !memberId) {
    return res.status(400).json({ message: 'memberId or email/phone is required to remove member' });
  }
  try {
    const user = await prisma.user.findFirst({
      where: {
        role: 'MEMBER',
        ...(memberId
          ? { id: memberId }
          : {
              OR: [
                email ? { email } : undefined,
                phone ? { phone } : undefined,
              ].filter(Boolean),
            }),
      },
    });
    if (!user) return res.status(404).json({ message: 'Member not found' });

    const membership = await prisma.membership.findFirst({
      where: { groupId, userId: user.id, isActive: true },
    });
    if (!membership) {
      return res.status(404).json({ message: 'Membership not found in this group' });
    }

    await prisma.membership.update({
      where: { id: membership.id },
      data: { isActive: false },
    });
    return res.json({ message: 'Member removed from group' });
  } catch (error) {
    console.error('Remove member from group error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function listGroupMembers(req, res) {
  const { id: groupId } = req.params;
  const search = (req.query.search || '').toString().trim();
  try {
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      select: { id: true, tenantId: true, name: true },
    });
    if (!group) return res.status(404).json({ message: 'Group not found' });

    const memberships = await prisma.membership.findMany({
      where: {
        groupId,
        isActive: true,
        ...(search
          ? {
              user: {
                OR: [
                  { displayName: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                  { phone: { contains: search, mode: 'insensitive' } },
                ],
              },
            }
          : {}),
      },
      include: {
        user: {
          select: { id: true, displayName: true, email: true, phone: true, avatarUrl: true },
        },
      },
    });

    const data = memberships.map((m) => ({
      id: m.id,
      user: m.user,
      joinMonth: m.joinMonth,
      isActive: m.isActive,
    }));

    return res.json({ group: { id: group.id, name: group.name }, members: data });
  } catch (error) {
    console.error('List group members error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getPaymentMethods(req, res) {
  const { id: groupId } = req.params;
  try {
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      select: {
        id: true,
        name: true,
        tenantId: true,
        paymentCashEnabled: true,
        paymentUpiId: true,
        paymentUpiNumber: true,
        paymentScannerUrl: true,
      },
    });
    if (!group) return res.status(404).json({ message: 'Group not found' });

    if (req.user.role === 'MEMBER') {
      const membership = await prisma.membership.findFirst({
        where: { groupId, userId: req.user.id, isActive: true },
      });
      if (!membership) {
        return res.status(403).json({ message: 'Forbidden' });
      }
    } else if (req.user.role !== 'SUPER_ADMIN' && group.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    return res.json({
      groupId: group.id,
      name: group.name,
      paymentMethods: formatPaymentMethods(group),
    });
  } catch (error) {
    console.error('Get payment methods error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updatePaymentMethods(req, res) {
  const { id: groupId } = req.params;
  const {
    paymentCashEnabled,
    paymentUpiId,
    paymentUpiNumber,
    paymentScannerUrl,
    removeScannerImage,
    // common frontend aliases
    cashEnabled,
    upiId,
    upiNumber,
    scannerImageUrl,
  } = req.body || {};
  try {
    const group = await prisma.group.findUnique({
      where: { id: groupId },
    });
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (req.user.role !== 'SUPER_ADMIN' && group.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const data = {};
    const cashFlag = paymentCashEnabled !== undefined ? paymentCashEnabled : cashEnabled;
    if (cashFlag !== undefined) {
      data.paymentCashEnabled = parseBoolean(cashFlag, true);
    }
    const upiIdValue = paymentUpiId !== undefined ? paymentUpiId : upiId;
    if (upiIdValue !== undefined) {
      data.paymentUpiId = upiIdValue ? upiIdValue.toString().trim() : null;
    }
    const upiNumberValue = paymentUpiNumber !== undefined ? paymentUpiNumber : upiNumber;
    if (upiNumberValue !== undefined) {
      data.paymentUpiNumber = upiNumberValue ? upiNumberValue.toString().trim() : null;
    }

    let nextScannerUrl = group.paymentScannerUrl;
    const scannerUrlValue =
      paymentScannerUrl !== undefined
        ? paymentScannerUrl
        : scannerImageUrl !== undefined
        ? scannerImageUrl
        : undefined;
    if (scannerUrlValue !== undefined) {
      nextScannerUrl = scannerUrlValue ? scannerUrlValue.toString().trim() : null;
    }
    if (req.file) {
      const upload = await uploadImageToS3(req.file, 'groups/payment-scanners');
      nextScannerUrl = upload.url;
    }
    if (removeScannerImage !== undefined && parseBoolean(removeScannerImage, false)) {
      nextScannerUrl = null;
    }
    if (nextScannerUrl !== group.paymentScannerUrl) {
      data.paymentScannerUrl = nextScannerUrl;
    }

    if (!Object.keys(data).length) {
      return res.status(400).json({ message: 'No payment settings provided' });
    }

    const updated = await prisma.group.update({
      where: { id: groupId },
      data,
      select: {
        id: true,
        name: true,
        paymentCashEnabled: true,
        paymentUpiId: true,
        paymentUpiNumber: true,
        paymentScannerUrl: true,
      },
    });

    return res.json({
      groupId: updated.id,
      name: updated.name,
      paymentMethods: formatPaymentMethods(updated),
    });
  } catch (error) {
    console.error('Update payment methods error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getContributionDays(req, res) {
  const { id: groupId } = req.params;
  try {
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      select: {
        id: true,
        name: true,
        tenantId: true,
        contributionScheduleType: true,
        contributionDays: true,
      },
    });
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (req.user.role !== 'SUPER_ADMIN' && group.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    return res.json({
      groupId: group.id,
      name: group.name,
      scheduleType: group.contributionScheduleType,
      contributionDays: group.contributionDays,
    });
  } catch (error) {
    console.error('Get contribution days error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateContributionDays(req, res) {
  const { id: groupId } = req.params;
  const { contributionScheduleType, contributionDays } = req.body || {};
  const scheduleType = (contributionScheduleType || '').toString().trim().toUpperCase();
  if (!scheduleType) {
    return res.status(400).json({ message: 'contributionScheduleType is required' });
  }
  if (!['WEEKLY', 'MONTHLY', 'QUARTERLY'].includes(scheduleType)) {
    return res.status(400).json({ message: 'contributionScheduleType must be WEEKLY, MONTHLY, or QUARTERLY' });
  }
  const days = parseStringArray(contributionDays);
  if (!days.length) {
    return res.status(400).json({ message: 'contributionDays must include at least one entry' });
  }

  try {
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      select: { tenantId: true, id: true, name: true },
    });
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (req.user.role !== 'SUPER_ADMIN' && group.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const updated = await prisma.group.update({
      where: { id: groupId },
      data: {
        contributionScheduleType: scheduleType,
        contributionDays: days,
      },
      select: {
        id: true,
        name: true,
        contributionScheduleType: true,
        contributionDays: true,
      },
    });

    return res.json({
      groupId: updated.id,
      name: updated.name,
      scheduleType: updated.contributionScheduleType,
      contributionDays: updated.contributionDays,
    });
  } catch (error) {
    console.error('Update contribution days error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  listGroups,
  createGroup,
  getGroup,
  updateGroup,
  closeGroup,
  addMemberToGroup,
  removeMemberFromGroup,
  listGroupMembers,
  getPaymentMethods,
  updatePaymentMethods,
};
