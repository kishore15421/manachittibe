const express = require('express');
const auctionController = require('../controllers/auction.controller');
const { requireAuth, requireRoles } = require('../middleware/auth');

const router = express.Router();

router.get('/auctions', requireAuth, auctionController.listAuctions);
router.post(
  '/groups/:groupId/auctions',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  auctionController.createAuction
);

router.get('/auctions/:id', requireAuth, auctionController.getAuction);

router.post(
  '/auctions/:id/bids',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'MEMBER', 'SUPER_ADMIN'),
  auctionController.createBid
);

router.post(
  '/auctions/:id/close',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  auctionController.closeAuction
);

module.exports = router;
