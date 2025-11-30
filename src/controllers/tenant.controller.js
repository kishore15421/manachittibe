const bcrypt = require('bcrypt');
const prisma = require('../db/prisma');
const { parsePagination, buildOrderBy, buildSearchFilter } = require('../utils/query');
const { uploadImageToS3 } = require('../lib/s3');

const OWNER_ROLE = 'OWNER';

const formatTenantResponse = (tenant) => {
  if (!tenant) {
    return tenant;
  }
  const { users = [], subscriptions = [], state, district, pincode, ...tenantData } = tenant;
  const owner = users[0];
  const subscription = subscriptions[0];
  return {
    ...tenantData,
    email: owner?.email || null,
    contact: owner?.phone || null,
    status: subscription?.status || null,
    subscription: subscription
      ? {
          id: subscription.id,
          planCode: subscription.planCode,
          status: subscription.status,
          startedAt: subscription.startedAt,
          expiresAt: subscription.expiresAt,
          upToGroups: subscription.upToGroups,
          upToMembers: subscription.upToMembers,
          subscriptionAmount: subscription.subscriptionAmount,
          perMemberAmount: subscription.perMemberAmount,
          externalCustomerId: subscription.externalCustomerId,
          externalSubscriptionId: subscription.externalSubscriptionId,
          popular: subscription.popular,
        }
      : null,
    state: state
      ? {
          id: state.id,
          name: state.name,
          code: state.code,
        }
      : null,
    district: district
      ? {
          id: district.id,
          name: district.name,
          code: district.code,
          stateId: district.stateId,
        }
      : null,
    pincode: pincode
      ? {
          id: pincode.id,
          code: pincode.code,
          districtId: pincode.districtId,
        }
      : null,
  };
};

async function createTenant(req, res) {
  const {
    name,
    slug,
    adminEmail,
    adminPassword,
    adminDisplayName,
    adminPhone,
    stateId: rawStateId,
    districtId: rawDistrictId,
    pincodeId: rawPincodeId,
    subscriptionId,
    subscriptionStatus,
  } = req.body || {};
  if (!name || !slug || !adminEmail || !adminPassword || !subscriptionId || !rawStateId || !rawDistrictId || !rawPincodeId) {
    return res.status(400).json({ message: 'Missing required fields' });
  }
  try {
    let logoUrl;
    if (req.file) {
      const upload = await uploadImageToS3(req.file, 'tenants/logos');
      logoUrl = upload.url;
    }

    const [existingUser, existingTenantSlug] = await Promise.all([
      prisma.user.findUnique({ where: { email: adminEmail } }),
      prisma.tenant.findUnique({ where: { slug } }),
    ]);
    if (existingUser) {
      return res.status(409).json({ message: 'Admin email already exists. Use a different email.' });
    }
    if (existingTenantSlug) {
      return res.status(409).json({ message: 'Slug already in use. Choose a different slug.' });
    }

    let stateId = rawStateId || null;
    let districtId = rawDistrictId || null;
    let pincodeId = rawPincodeId || null;

    if (stateId) {
      const state = await prisma.state.findUnique({ where: { id: stateId } });
      if (!state) {
        return res.status(400).json({ message: 'Invalid stateId' });
      }
    }

    if (districtId) {
      const district = await prisma.district.findUnique({ where: { id: districtId } });
      if (!district) {
        return res.status(400).json({ message: 'Invalid districtId' });
      }
      if (stateId && district.stateId !== stateId) {
        return res.status(400).json({ message: 'districtId does not belong to stateId' });
      }
      if (!stateId) {
        stateId = district.stateId;
      }
    }

    if (pincodeId) {
      const pincode = await prisma.pincode.findUnique({
        where: { id: pincodeId },
        include: { district: true },
      });
      if (!pincode) {
        return res.status(400).json({ message: 'Invalid pincodeId' });
      }
      if (districtId && pincode.districtId !== districtId) {
        return res.status(400).json({ message: 'pincodeId does not belong to districtId' });
      }
      if (!districtId) {
        districtId = pincode.districtId;
      }
      if (!stateId && pincode.district) {
        stateId = pincode.district.stateId;
      }
      if (stateId && pincode.district && pincode.district.stateId !== stateId) {
        return res.status(400).json({ message: 'pincodeId does not belong to stateId' });
      }
    }

    const templateSubscription = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!templateSubscription) {
      return res.status(400).json({ message: 'Invalid subscriptionId' });
    }
    if (!templateSubscription.planCode) {
      return res.status(400).json({ message: 'Subscription planCode missing' });
    }

    const passwordHash = await bcrypt.hash(adminPassword, 10);
    const tenant = await prisma.tenant.create({
      data: {
        name,
        slug,
        logoUrl,
        stateId,
        districtId,
        pincodeId,
        subscriptions: {
          create: {
            planCode: templateSubscription.planCode,
            status: subscriptionStatus || templateSubscription.status || 'TRIAL',
            startedAt: new Date(),
            expiresAt: templateSubscription.expiresAt || null,
            upToGroups: templateSubscription.upToGroups || 0,
            upToMembers: templateSubscription.upToMembers || 0,
            subscriptionAmount: templateSubscription.subscriptionAmount || 0,
            perMemberAmount: templateSubscription.perMemberAmount || null,
            popular: templateSubscription.popular || false,
            externalCustomerId: templateSubscription.externalCustomerId || null,
            externalSubscriptionId: templateSubscription.externalSubscriptionId || null,
          },
        },
        users: {
          create: {
            email: adminEmail,
            passwordHash,
            role: OWNER_ROLE,
            displayName: adminDisplayName || name,
            phone: adminPhone || null,
            isActive: true,
          },
        },
      },
      include: {
        users: true,
        subscriptions: {
          select: {
            id: true,
            planCode: true,
            status: true,
            startedAt: true,
            expiresAt: true,
            upToGroups: true,
            upToMembers: true,
            subscriptionAmount: true,
            perMemberAmount: true,
            externalCustomerId: true,
            externalSubscriptionId: true,
            popular: true,
          },
        },
        state: true,
        district: true,
        pincode: true,
      },
    });
    const owner = tenant.users[0];
    return res.status(201).json({
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        logoUrl: tenant.logoUrl,
        state: tenant.state
          ? { id: tenant.state.id, name: tenant.state.name, code: tenant.state.code }
          : null,
        district: tenant.district
          ? {
              id: tenant.district.id,
              name: tenant.district.name,
              code: tenant.district.code,
              stateId: tenant.district.stateId,
            }
          : null,
        pincode: tenant.pincode
          ? { id: tenant.pincode.id, code: tenant.pincode.code, districtId: tenant.pincode.districtId }
          : null,
        subscription:
          tenant.subscriptions && tenant.subscriptions[0]
            ? {
                id: tenant.subscriptions[0].id,
                planCode: tenant.subscriptions[0].planCode,
                status: tenant.subscriptions[0].status,
                startedAt: tenant.subscriptions[0].startedAt,
                expiresAt: tenant.subscriptions[0].expiresAt,
                upToGroups: tenant.subscriptions[0].upToGroups,
                upToMembers: tenant.subscriptions[0].upToMembers,
                subscriptionAmount: tenant.subscriptions[0].subscriptionAmount,
                perMemberAmount: tenant.subscriptions[0].perMemberAmount,
                externalCustomerId: tenant.subscriptions[0].externalCustomerId,
                externalSubscriptionId: tenant.subscriptions[0].externalSubscriptionId,
                popular: tenant.subscriptions[0].popular,
              }
            : null,
        createdAt: tenant.createdAt,
      },
      owner: {
        id: owner.id,
        email: owner.email,
        displayName: owner.displayName,
        phone: owner.phone,
        role: owner.role,
        tenantId: owner.tenantId,
      },
    });
  } catch (error) {
    if (error.code === 'P2002' && Array.isArray(error.meta?.target)) {
      if (error.meta.target.includes('slug')) {
        return res.status(409).json({ message: 'Slug already in use. Choose a different slug.' });
      }
      if (error.meta.target.includes('email')) {
        return res.status(409).json({ message: 'Admin email already exists. Use a different email.' });
      }
    }
    console.error('Create tenant error', error);
    return res.status(500).json({ message: error.message || 'Unexpected error' });
  }
}

async function listTenants(_req, res) {
  const { page, pageSize, skip, take } = parsePagination(_req.query);
  const orderBy = buildOrderBy(_req.query, ['name', 'slug', 'createdAt'], { createdAt: 'desc' });
  const searchFilter = buildSearchFilter(_req.query.search, ['name', 'slug', 'users.some.email']);
  const status = _req.query.status;
  const where = {};
  if (searchFilter) {
    where.OR = searchFilter.OR;
  }
  if (status) {
    where.subscriptions = { some: { status } };
  }
  try {
    const [tenants, total] = await Promise.all([
      prisma.tenant.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          _count: {
            select: { groups: true, memberships: true },
          },
          users: {
            where: { role: OWNER_ROLE },
            select: { email: true, phone: true },
            orderBy: { createdAt: 'asc' },
            take: 1,
          },
          subscriptions: {
            select: {
              id: true,
              planCode: true,
              status: true,
              startedAt: true,
              expiresAt: true,
              upToGroups: true,
              upToMembers: true,
              subscriptionAmount: true,
              perMemberAmount: true,
              externalCustomerId: true,
              externalSubscriptionId: true,
              popular: true,
            },
          },
          state: { select: { id: true, name: true, code: true } },
          district: { select: { id: true, name: true, code: true, stateId: true } },
          pincode: { select: { id: true, code: true, districtId: true } },
        },
      }),
      prisma.tenant.count({ where }),
    ]);
    const formattedTenants = tenants.map(formatTenantResponse);
    return res.json({
      data: formattedTenants,
      meta: {
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error('List tenants error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getTenant(req, res) {
  const { id } = req.params;
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            groups: true,
            memberships: true,
          },
        },
        users: {
          where: { role: OWNER_ROLE },
          select: { email: true, phone: true },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
        subscriptions: {
          select: {
            id: true,
            planCode: true,
            status: true,
            startedAt: true,
            expiresAt: true,
            upToGroups: true,
            upToMembers: true,
            subscriptionAmount: true,
            perMemberAmount: true,
            externalCustomerId: true,
            externalSubscriptionId: true,
            popular: true,
          },
        },
        state: { select: { id: true, name: true, code: true } },
        district: { select: { id: true, name: true, code: true, stateId: true } },
        pincode: { select: { id: true, code: true, districtId: true } },
      },
    });
    if (!tenant) {
      return res.status(404).json({ message: 'Tenant not found' });
    }
    const formattedTenant = formatTenantResponse(tenant);
    return res.json({
      tenant: formattedTenant,
      stats: {
        groupCount: tenant._count.groups,
        memberCount: tenant._count.memberships,
      },
    });
  } catch (error) {
    console.error('Get tenant error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateTenantStatus(req, res) {
  const { id } = req.params;
  const { status, planCode } = req.body || {};
  try {
    const tenant = await prisma.tenant.update({
      where: { id },
      data: {
        updatedAt: new Date(),
        subscriptions: planCode
          ? {
              updateMany: {
                where: { tenantId: id },
                data: { planCode },
              },
            }
          : undefined,
      },
    });

    if (status) {
      await prisma.subscription.updateMany({
        where: { tenantId: id },
        data: { status },
      });
      await prisma.user.updateMany({
        where: { tenantId: id },
        data: { isActive: status !== 'INACTIVE' },
      });
    }

    return res.json({ tenant });
  } catch (error) {
    console.error('Update tenant status error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deleteTenant(req, res) {
  const { id } = req.params;
  try {
    await prisma.$transaction([
      prisma.ledgerEntry.deleteMany({ where: { tenantId: id } }),
      prisma.notification.deleteMany({ where: { tenantId: id } }),
      prisma.winner.deleteMany({ where: { tenantId: id } }),
      prisma.bid.deleteMany({ where: { tenantId: id } }),
      prisma.auction.deleteMany({ where: { tenantId: id } }),
      prisma.collection.deleteMany({ where: { tenantId: id } }),
      prisma.paymentRequest.deleteMany({ where: { tenantId: id } }),
      prisma.membership.deleteMany({ where: { tenantId: id } }),
      prisma.group.deleteMany({ where: { tenantId: id } }),
      prisma.user.deleteMany({ where: { tenantId: id } }),
      prisma.subscription.deleteMany({ where: { tenantId: id } }),
      prisma.tenant.delete({ where: { id } }),
    ]);
    return res.json({ message: 'Tenant deleted' });
  } catch (error) {
    console.error('Delete tenant error', error);
    return res.status(500).json({ message: error.message || 'Unexpected error' });
  }
}

module.exports = {
  createTenant,
  listTenants,
  getTenant,
  updateTenantStatus,
  deleteTenant,
};
