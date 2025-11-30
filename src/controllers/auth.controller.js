const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../db/prisma');
const { JWT_SECRET } = require('../config/env');

const capabilityMap = {
  SUPER_ADMIN: [
    'PLATFORM_ADMIN',
    'TENANT_MANAGE',
    'GROUP_CRUD',
    'MEMBER_CRUD',
    'BID_VIEW',
    'BID_PLACE',
    'REPORT_VIEW',
  ],
  OWNER: ['TENANT_ADMIN', 'GROUP_CRUD', 'MEMBER_CRUD', 'BID_VIEW', 'BID_MANAGE', 'REPORT_VIEW'],
  ADMIN: ['TENANT_ADMIN', 'GROUP_CRUD', 'MEMBER_CRUD', 'BID_VIEW', 'BID_MANAGE', 'REPORT_VIEW'],
  STAFF: ['GROUP_CRUD', 'MEMBER_CRUD', 'BID_VIEW'],
  MEMBER: ['BID_PLACE', 'SELF_VIEW', 'SELF_DUES_VIEW'],
};

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
      email: user.email,
      displayName: user.displayName,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function buildUserPayload(user) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    displayName: user.displayName,
    role: user.role,
    tenantId: user.tenantId,
    tenant: user.tenant
      ? {
          id: user.tenant.id,
          name: user.tenant.name,
          slug: user.tenant.slug,
          logoUrl: user.tenant.logoUrl,
        }
      : null,
    avatarUrl: user.avatarUrl,
  };
}

function extractFirstMatch(body, matcher) {
  if (!body || typeof body !== 'object') return '';
  for (const key of Object.keys(body)) {
    if (matcher(key)) {
      const val = body[key];
      if (val !== undefined && val !== null) {
        return val.toString().trim();
      }
    }
  }
  return '';
}

async function login(req, res) {
  const { email: rawEmail, phone: rawPhone, password: rawPassword, identifier } = req.body || {};
  const fallbackIdentifier = extractFirstMatch(req.body, (k) => k.toLowerCase().includes('identifier'));
  const fallbackPassword = extractFirstMatch(req.body, (k) => k.toLowerCase().includes('password'));

  const password = (rawPassword || fallbackPassword || '').toString();
  const email = (rawEmail || '').toString().trim();
  const phone = (rawPhone || '').toString().trim();
  const idValue = (identifier || fallbackIdentifier || '').toString().trim();

  let lookupEmail = email;
  let lookupPhone = phone;
  if (!lookupEmail && !lookupPhone && idValue) {
    if (idValue.includes('@')) {
      lookupEmail = idValue;
    } else {
      lookupPhone = idValue;
    }
  }

  if ((!lookupEmail && !lookupPhone) || !password) {
    return res.status(400).json({ message: 'Email/phone and password required' });
  }

  const phoneDigits = lookupPhone ? lookupPhone.replace(/\D/g, '') : '';
  const exactPhoneFilters = [];
  const loosePhoneFilters = [];
  if (lookupPhone) {
    exactPhoneFilters.push({ phone: lookupPhone });
  }
  if (phoneDigits && phoneDigits.length >= 6) {
    exactPhoneFilters.push({ phone: phoneDigits });
    exactPhoneFilters.push({ phone: `+${phoneDigits}` });
    loosePhoneFilters.push({ phone: { endsWith: phoneDigits } });
    loosePhoneFilters.push({ phone: { contains: phoneDigits } });
  }

  try {
    let user =
      (await prisma.user.findFirst({
        where: {
          isActive: true,
          OR: [lookupEmail ? { email: lookupEmail } : undefined, ...exactPhoneFilters].filter(Boolean),
        },
        include: { tenant: true },
      })) ||
      (await prisma.user.findFirst({
        where: {
          isActive: true,
          OR: [lookupEmail ? { email: lookupEmail } : undefined, ...loosePhoneFilters].filter(Boolean),
        },
        include: { tenant: true },
      }));
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    const token = jwt.sign(
      {
        sub: user.id,
        tenantId: user.tenantId,
        role: user.role,
        email: user.email,
        displayName: user.displayName,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    const payload = buildUserPayload(user);
    return res.json({
      token,
      user: payload,
      capabilities: capabilityMap[user.role] || [],
    });
  } catch (error) {
    console.error('Login error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function me(req, res) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { tenant: true },
    });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    return res.json({
      user: buildUserPayload(user),
      capabilities: capabilityMap[user.role] || [],
    });
  } catch (error) {
    console.error('Me error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function register(req, res) {
  const { email, phone, password, displayName, tenantId: bodyTenantId, groups: rawGroups } = req.body || {};
  if ((!email && !phone) || !password) {
    return res.status(400).json({ message: 'Email or phone and password are required' });
  }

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

  try {
    if (email) {
      const existingEmail = await prisma.user.findUnique({ where: { email } });
      if (existingEmail) return res.status(409).json({ message: 'Email already registered' });
    }
    if (phone) {
      const existingPhone = await prisma.user.findFirst({ where: { phone } });
      if (existingPhone) return res.status(409).json({ message: 'Phone already registered' });
    }

    let targetTenantId = bodyTenantId || null;
    let membershipData = [];
    if (groups.length) {
      const groupRecords = await prisma.group.findMany({
        where: { id: { in: groups } },
        select: { id: true, tenantId: true },
      });
      if (groupRecords.length !== groups.length) {
        return res.status(400).json({ message: 'One or more groups are invalid' });
      }
      const tenantIds = Array.from(new Set(groupRecords.map((g) => g.tenantId)));
      if (tenantIds.length > 1) {
        return res.status(400).json({ message: 'All groups must belong to the same tenant' });
      }
      targetTenantId = targetTenantId || tenantIds[0];
      membershipData = groupRecords.map((g) => ({
        tenantId: g.tenantId,
        groupId: g.id,
        joinMonth: new Date().toISOString().slice(0, 7),
      }));
    }

    if (targetTenantId) {
      const [subscription, activeMemberships] = await Promise.all([
        prisma.subscription.findFirst({ where: { tenantId: targetTenantId }, select: { upToMembers: true } }),
        prisma.membership.count({ where: { tenantId: targetTenantId, isActive: true } }),
      ]);
      const requestedMemberships = membershipData.length;
      if (subscription?.upToMembers && activeMemberships + requestedMemberships > subscription.upToMembers) {
        return res
          .status(400)
          .json({ message: `Member limit reached (${subscription.upToMembers}). Can't add more memberships.` });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        tenantId: targetTenantId,
        role: 'MEMBER',
        displayName: displayName || email || phone || 'Member',
        email: email || null,
        phone: phone || null,
        passwordHash,
        memberships: membershipData.length
          ? {
              create: membershipData,
            }
          : undefined,
      },
      include: {
        tenant: true,
      },
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: buildUserPayload(user),
      capabilities: capabilityMap[user.role] || [],
    });
  } catch (error) {
    console.error('Register error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  login,
  me,
  register,
};
