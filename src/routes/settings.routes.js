const express = require('express');
const settingsController = require('../controllers/settings.controller');
const { requireAuth, requireRoles } = require('../middleware/auth');

const router = express.Router();
const adminRoles = ['SUPER_ADMIN'];

// Payment Statuses
router.get('/payment-statuses', requireAuth, requireRoles(...adminRoles), settingsController.listPaymentStatuses);
router.post('/payment-statuses', requireAuth, requireRoles(...adminRoles), settingsController.createPaymentStatus);
router.patch('/payment-statuses/:id', requireAuth, requireRoles(...adminRoles), settingsController.updatePaymentStatus);
router.delete('/payment-statuses/:id', requireAuth, requireRoles(...adminRoles), settingsController.deletePaymentStatus);

// States
router.get('/states', requireAuth, requireRoles(...adminRoles), settingsController.listStates);
router.post('/states', requireAuth, requireRoles(...adminRoles), settingsController.createState);
router.patch('/states/:id', requireAuth, requireRoles(...adminRoles), settingsController.updateState);
router.delete('/states/:id', requireAuth, requireRoles(...adminRoles), settingsController.deleteState);

// Districts
router.get('/districts', requireAuth, requireRoles(...adminRoles), settingsController.listDistricts);
router.post('/districts', requireAuth, requireRoles(...adminRoles), settingsController.createDistrict);
router.patch('/districts/:id', requireAuth, requireRoles(...adminRoles), settingsController.updateDistrict);
router.delete('/districts/:id', requireAuth, requireRoles(...adminRoles), settingsController.deleteDistrict);

// Pincodes
router.get('/pincodes', requireAuth, requireRoles(...adminRoles), settingsController.listPincodes);
router.post('/pincodes', requireAuth, requireRoles(...adminRoles), settingsController.createPincode);
router.patch('/pincodes/:id', requireAuth, requireRoles(...adminRoles), settingsController.updatePincode);
router.delete('/pincodes/:id', requireAuth, requireRoles(...adminRoles), settingsController.deletePincode);

// Operational Areas
router.get('/operational-areas', requireAuth, requireRoles(...adminRoles), settingsController.listOperationalAreas);
router.post('/operational-areas', requireAuth, requireRoles(...adminRoles), settingsController.createOperationalArea);
router.patch(
  '/operational-areas/:id',
  requireAuth,
  requireRoles(...adminRoles),
  settingsController.updateOperationalArea
);
router.delete(
  '/operational-areas/:id',
  requireAuth,
  requireRoles(...adminRoles),
  settingsController.deleteOperationalArea
);

// Subscriptions
router.get('/subscriptions', requireAuth, requireRoles(...adminRoles), settingsController.listSubscriptions);
router.post('/subscriptions', requireAuth, requireRoles(...adminRoles), settingsController.createSubscription);
router.patch('/subscriptions/:id', requireAuth, requireRoles(...adminRoles), settingsController.updateSubscription);
router.delete('/subscriptions/:id', requireAuth, requireRoles(...adminRoles), settingsController.deleteSubscription);

module.exports = router;
