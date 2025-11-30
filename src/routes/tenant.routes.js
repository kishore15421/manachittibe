const express = require('express');
const tenantController = require('../controllers/tenant.controller');
const { requireAuth, requireRoles, requireSameTenantOrSuperAdmin } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

const safeUpload = (fieldName) => (req, res, next) =>
  upload.single(fieldName)(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message });
    return next();
  });

router.post('/', safeUpload('logo'), tenantController.createTenant);

router.get('/', requireAuth, requireRoles('SUPER_ADMIN'), tenantController.listTenants);

router.get(
  '/:id',
  requireAuth,
  (req, _res, next) => {
    req.tenantId = req.params.id;
    next();
  },
  requireSameTenantOrSuperAdmin,
  tenantController.getTenant
);

router.patch(
  '/:id/status',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  tenantController.updateTenantStatus
);

router.delete(
  '/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  tenantController.deleteTenant
);

module.exports = router;
