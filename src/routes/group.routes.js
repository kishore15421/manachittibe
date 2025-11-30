const express = require('express');
const groupController = require('../controllers/group.controller');
const { requireAuth, requireRoles, requireSameTenantOrSuperAdmin } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

const safeUpload = (fieldName) => (req, res, next) =>
  upload.single(fieldName)(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message });
    return next();
  });

router.get('/', requireAuth, groupController.listGroups);

router.post(
  '/',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  safeUpload('photo'),
  (req, res, next) => {
    const tenantId = (req.body?.tenantId || req.user?.tenantId || '').toString().trim();
    if (!tenantId) {
      return res.status(400).json({ message: 'tenantId is required' });
    }
    req.tenantId = tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.createGroup
);

router.get(
  '/:id',
  requireAuth,
  (req, _res, next) => {
    req.tenantId = req.query.tenantId || req.user.tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.getGroup
);

router.get(
  '/:id/payment-methods',
  requireAuth,
  (req, _res, next) => {
    req.tenantId = req.query.tenantId || req.user.tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.getPaymentMethods
);

router.patch(
  '/:id',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  safeUpload('photo'),
  (req, res, next) => {
    const tenantId = (req.body?.tenantId || req.user?.tenantId || '').toString().trim();
    if (!tenantId) {
      return res.status(400).json({ message: 'tenantId is required' });
    }
    req.tenantId = tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.updateGroup
);

router.put(
  '/:id/payment-methods',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  safeUpload('scannerImage'),
  (req, res, next) => {
    const tenantId =
      (req.user?.tenantId || req.body?.tenantId || req.query?.tenantId || '').toString().trim() || null;
    if (!tenantId && req.user.role !== 'SUPER_ADMIN') {
      return res.status(400).json({ message: 'tenantId is required' });
    }
    req.tenantId = tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.updatePaymentMethods
);

router.delete(
  '/:id',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  (req, res, next) => {
    const tenantId = (req.body?.tenantId || req.user?.tenantId || '').toString().trim();
    if (!tenantId) {
      return res.status(400).json({ message: 'tenantId is required' });
    }
    req.tenantId = tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.closeGroup
);

router.get(
  '/:id/members',
  requireAuth,
  (req, res, next) => {
    const tenantId = (req.query?.tenantId || req.user?.tenantId || '').toString().trim();
    if (!tenantId) return res.status(400).json({ message: 'tenantId is required' });
    req.tenantId = tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.listGroupMembers
);

router.post(
  '/:id/members',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  (req, res, next) => {
    // tenantId derived from user or explicit body
    const tenantId = (req.body?.tenantId || req.user?.tenantId || '').toString().trim();
    if (!tenantId) return res.status(400).json({ message: 'tenantId is required' });
    req.tenantId = tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.addMemberToGroup
);

router.delete(
  '/:id/members',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  (req, res, next) => {
    const tenantId = (req.body?.tenantId || req.user?.tenantId || '').toString().trim();
    if (!tenantId) return res.status(400).json({ message: 'tenantId is required' });
    req.tenantId = tenantId;
    next();
  },
  requireSameTenantOrSuperAdmin,
  groupController.removeMemberFromGroup
);

module.exports = router;
