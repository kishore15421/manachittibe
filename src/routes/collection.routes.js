const express = require('express');
const collectionController = require('../controllers/collection.controller');
const { requireAuth, requireRoles } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

const safeUpload = (fieldName) => (req, res, next) =>
  upload.single(fieldName)(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message });
    return next();
  });

router.get('/groups/:groupId/collections', requireAuth, collectionController.listGroupCollections);

router.post(
  '/groups/:groupId/collections/record',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  collectionController.recordCollection
);

router.get('/groups/:groupId/payment-requests', requireAuth, collectionController.listPaymentRequests);

router.post(
  '/groups/:groupId/payment-requests',
  requireAuth,
  safeUpload('screenshot'),
  collectionController.createPaymentRequest
);

router.post(
  '/payment-requests/:paymentRequestId/decision',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  collectionController.reviewPaymentRequest
);

module.exports = router;
