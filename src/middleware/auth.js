const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: payload.sub,
      tenantId: payload.tenantId || null,
      role: payload.role,
      email: payload.email,
      displayName: payload.displayName,
    };
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
}

function requireRoles(...roles) {
  return function roleGuard(req, res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    return next();
  };
}

function requireSameTenantOrSuperAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  if (req.user.role === 'SUPER_ADMIN') {
    return next();
  }

  const tenantHint =
    req.tenantId ||
    req.params.tenantId ||
    req.params.id ||
    req.body.tenantId ||
    req.query.tenantId;

  if (tenantHint && tenantHint !== req.user.tenantId) {
    return res.status(403).json({ message: 'Forbidden' });
  }

  req.tenantId = req.user.tenantId;
  return next();
}

module.exports = {
  requireAuth,
  requireRoles,
  requireSameTenantOrSuperAdmin,
};
