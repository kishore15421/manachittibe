const bcrypt = require('bcrypt');
const prisma = require('../db/prisma');
const { parsePagination, buildOrderBy, buildSearchFilter } = require('../utils/query');
const { uploadImageToS3 } = require('../lib/s3');

function summarizeMemberships(memberships) {
  let totalDue = 0;
  let totalPaid = 0;
  let nextDueMonth = null;

  memberships.forEach((membership) => {
    membership.collections.forEach((collection) => {
      totalDue += collection.amountDue;
      totalPaid += collection.amountPaid;
      if (collection.status !== 'PAID') {
        if (!nextDueMonth || collection.periodMonth < nextDueMonth) {
          nextDueMonth = collection.periodMonth;
        }
      }
    });
  });

  return {
    totalDue,
    totalPaid,
    nextDueMonth,
  };
}

async function listMembers(req, res) {
  const isSuperAdmin = req.user.role === 'SUPER_ADMIN';
  const tenantId = isSuperAdmin ? req.query.tenantId : req.user.tenantId;

  const { page, pageSize, skip, take } = parsePagination(req.query);
  const orderBy = buildOrderBy(req.query, ['createdAt', 'displayName', 'email'], { createdAt: 'desc' });
  const searchFilter = buildSearchFilter(req.query.search, ['displayName', 'email', 'phone']);
  const statusFilter = req.query.isActive;
  const groupFilter = req.query.groupId;

  try {
    const where = {
      role: 'MEMBER',
      ...(tenantId ? { tenantId } : {}),
    };
    if (typeof statusFilter === 'string') {
      if (statusFilter.toLowerCase() === 'true') where.isActive = true;
      if (statusFilter.toLowerCase() === 'false') where.isActive = false;
    }
    if (groupFilter) {
      where.memberships = { some: { groupId: groupFilter, isActive: true } };
    }
    if (searchFilter) {
      where.OR = searchFilter.OR;
    }
    const [members, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          tenant: {
            select: { id: true, name: true },
          },
          memberships: {
            include: {
              group: true,
              collections: true,
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    const result = members.map((member) => ({
      id: member.id,
      tenantId: member.tenantId,
      tenant: member.tenant ? { id: member.tenant.id, name: member.tenant.name } : null,
    email: member.email,
    avatarUrl: member.avatarUrl,
    displayName: member.displayName,
    phone: member.phone,
    isActive: member.isActive,
    groupsCount: member.memberships.length,
    groupsCountActive: member.memberships.filter((m) => m.isActive).length,
      memberships: member.memberships.map((m) => ({
        id: m.id,
        group: { id: m.group.id, name: m.group.name },
        joinMonth: m.joinMonth,
        isActive: m.isActive,
      })),
      dues: summarizeMemberships(member.memberships),
    }));

    return res.json({
      data: result,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error('List members error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createMember(req, res) {
  const { displayName, email, phone } = req.body || {};
  const rawGroups = req.body?.groups;
  let groups = [];
  if (Array.isArray(rawGroups)) {
    groups = rawGroups;
  } else if (typeof rawGroups === 'string' && rawGroups.trim()) {
    try {
      const parsed = JSON.parse(rawGroups);
      if (Array.isArray(parsed)) {
        groups = parsed;
      } else {
        groups = rawGroups.split(',').map((g) => g.trim()).filter(Boolean);
      }
    } catch (_e) {
      groups = rawGroups.split(',').map((g) => g.trim()).filter(Boolean);
    }
  }
  let avatarUrl;
  if (req.file) {
    const upload = await uploadImageToS3(req.file, 'members/photos');
    avatarUrl = upload.url;
  }
  if (!displayName) {
    return res.status(400).json({ message: 'displayName is required' });
  }
  if (!email && !phone) {
    return res.status(400).json({ message: 'email or phone is required' });
  }
  if (!req.body?.password) {
    return res.status(400).json({ message: 'password is required' });
  }
  try {
    let membershipData = [];
    if (groups.length) {
      const groupRecords = await prisma.group.findMany({
        where: { id: { in: groups } },
        select: { id: true, tenantId: true },
      });
      if (groupRecords.length !== groups.length) {
        return res.status(400).json({ message: 'Invalid group assignments' });
      }
      membershipData = groupRecords.map((g) => ({
        tenantId: g.tenantId,
        groupId: g.id,
        joinMonth: new Date().toISOString().slice(0, 7),
      }));

      // enforce per-tenant membership limits
      const perTenantAdds = membershipData.reduce((acc, m) => {
        acc[m.tenantId] = (acc[m.tenantId] || 0) + 1;
        return acc;
      }, {});
      const tenantIds = Object.keys(perTenantAdds);
      const subs = await prisma.subscription.findMany({
        where: { tenantId: { in: tenantIds } },
        select: { tenantId: true, upToMembers: true },
      });
      const activeCounts = await prisma.membership.groupBy({
        by: ['tenantId'],
        where: { tenantId: { in: tenantIds }, isActive: true },
        _count: { tenantId: true },
      });
      const activeMap = activeCounts.reduce((acc, row) => {
        acc[row.tenantId] = row._count.tenantId;
        return acc;
      }, {});
      for (const tId of tenantIds) {
        const sub = subs.find((s) => s.tenantId === tId);
        const limit = sub?.upToMembers;
        const current = activeMap[tId] || 0;
        const incoming = perTenantAdds[tId];
        if (limit && current + incoming > limit) {
          return res
            .status(400)
            .json({ message: `Member limit reached for tenant ${tId} (${limit}). Can't add more memberships.` });
        }
      }
    }

    const passwordHash = await bcrypt.hash(req.body.password, 10);
    const finalEmail =
      email ||
      (phone ? `${phone}-${Date.now()}@noemail.local` : `${Date.now()}-member@noemail.local`);

    const member = await prisma.user.create({
      data: {
        tenantId: null,
        role: 'MEMBER',
        displayName,
        email: finalEmail,
        phone: phone || null,
        avatarUrl: avatarUrl || null,
        passwordHash,
        memberships: membershipData.length
          ? {
              create: membershipData,
            }
          : undefined,
      },
      include: {
        tenant: {
          select: { id: true, name: true },
        },
        memberships: {
          include: { group: true },
        },
      },
    });
    return res.status(201).json({
      member: {
        id: member.id,
        email: member.email,
        displayName: member.displayName,
        phone: member.phone,
        avatarUrl: member.avatarUrl,
        tenantId: member.tenantId,
        tenant: member.tenant ? { id: member.tenant.id, name: member.tenant.name } : null,
        memberships: member.memberships.map((m) => ({
          id: m.id,
          group: { id: m.group.id, name: m.group.name },
        })),
      },
    });
  } catch (error) {
    console.error('Create member error', error);
    return res.status(500).json({ message: error.message || 'Unexpected error' });
  }
}

async function getMember(req, res) {
  const memberId = req.params.id;
  const isSelf = req.user.role === 'MEMBER' && req.user.id === memberId;

  if (req.user.role === 'MEMBER' && !isSelf) {
    return res.status(403).json({ message: 'Forbidden' });
  }

  try {
    const member = await prisma.user.findFirst({
      where: {
        id: memberId,
        role: 'MEMBER',
        tenantId: req.user.role === 'SUPER_ADMIN' ? undefined : req.user.tenantId,
      },
      include: {
        tenant: {
          select: { id: true, name: true },
        },
        memberships: {
          include: {
            group: true,
            collections: true,
          },
        },
      },
    });
    if (!member) {
      return res.status(404).json({ message: 'Member not found' });
    }
    return res.json({
      member: {
        id: member.id,
        email: member.email,
        displayName: member.displayName,
        phone: member.phone,
        avatarUrl: member.avatarUrl,
        tenantId: member.tenantId,
        createdAt: member.createdAt,
        updatedAt: member.updatedAt,
        tenant: member.tenant ? { id: member.tenant.id, name: member.tenant.name } : null,
        memberships: member.memberships.map((m) => ({
          id: m.id,
          group: { id: m.group.id, name: m.group.name },
          joinMonth: m.joinMonth,
        })),
      },
      dues: summarizeMemberships(member.memberships),
    });
  } catch (error) {
    console.error('Get member error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateMember(req, res) {
  const memberId = req.params.id;
  const { displayName, phone, isActive, groups } = req.body || {};
  const isSelf = req.user.role === 'MEMBER' && req.user.id === memberId;

  if (req.user.role === 'MEMBER' && !isSelf) {
    return res.status(403).json({ message: 'Forbidden' });
  }

  try {
    const data = {};
    if (displayName !== undefined) data.displayName = displayName;
    if (phone !== undefined) data.phone = phone;
    if (req.user.role !== 'MEMBER' && typeof isActive === 'boolean') {
      data.isActive = isActive;
    }

    const member = await prisma.user.update({
      where: { id: memberId },
      data,
    });

    if (req.user.role !== 'MEMBER' && Array.isArray(groups)) {
      const tenantId =
        req.user.role === 'SUPER_ADMIN' ? req.body.tenantId : req.user.tenantId;
      if (req.user.role === 'SUPER_ADMIN' && !tenantId) {
        return res.status(400).json({ message: 'tenantId required for membership updates' });
      }
      const [subscription, currentActiveMemberships, currentUserMemberships] = await Promise.all([
        prisma.subscription.findUnique({
          where: { tenantId },
          select: { upToMembers: true },
        }),
        prisma.membership.count({ where: { tenantId, isActive: true } }),
        prisma.membership.count({ where: { userId: memberId, isActive: true } }),
      ]);
      const proposedTotal =
        currentActiveMemberships - currentUserMemberships + (groups?.length || 0);
      if (subscription?.upToMembers && proposedTotal > subscription.upToMembers) {
        return res.status(400).json({
          message: `Member limit reached (${subscription.upToMembers}). Can't add more memberships.`,
        });
      }
      await prisma.membership.deleteMany({
        where: { userId: memberId },
      });
      if (groups.length) {
        await prisma.membership.createMany({
          data: groups.map((groupId) => ({
            tenantId,
            groupId,
            userId: memberId,
            joinMonth: new Date().toISOString().slice(0, 7),
          })),
        });
      }
    }

    return res.json(member);
  } catch (error) {
    console.error('Update member error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deleteMember(req, res) {
  const { id } = req.params;
  try {
    const member = await prisma.user.update({
      where: { id },
      data: { isActive: false },
    });
    return res.json(member);
  } catch (error) {
    console.error('Delete member error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function memberDues(req, res) {
  try {
    const memberships = await prisma.membership.findMany({
      where: { userId: req.user.id, isActive: true },
      include: {
        group: true,
        collections: true,
      },
    });
    const summary = memberships.map((membership) => {
      const upcoming = membership.collections
        .filter((c) => c.status === 'PENDING')
        .reduce((sum, c) => sum + (c.amountDue - c.amountPaid), 0);
      const overdue = membership.collections
        .filter((c) => c.status !== 'PAID' && c.periodMonth < new Date().toISOString().slice(0, 7))
        .reduce((sum, c) => sum + (c.amountDue - c.amountPaid), 0);
      return {
        group: {
          id: membership.group.id,
          name: membership.group.name,
        },
        upcomingDue: upcoming,
        overdueAmount: overdue,
      };
    });
    return res.json(summary);
  } catch (error) {
    console.error('Member dues error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  listMembers,
  createMember,
  getMember,
  updateMember,
  deleteMember,
  memberDues,
};
