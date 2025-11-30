const express = require('express');
const memberController = require('../controllers/member.controller');
const { requireAuth, requireRoles } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

const safeUpload = (fieldName) => (req, res, next) =>
  upload.single(fieldName)(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message });
    return next();
  });

router.get(
  '/',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  memberController.listMembers
);

router.post(
  '/',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  safeUpload('photo'),
  memberController.createMember
);

router.get('/me/dues', requireAuth, requireRoles('MEMBER'), memberController.memberDues);

router.get('/:id', requireAuth, memberController.getMember);

router.patch('/:id', requireAuth, memberController.updateMember);

router.delete(
  '/:id',
  requireAuth,
  requireRoles('OWNER', 'ADMIN', 'STAFF', 'SUPER_ADMIN'),
  memberController.deleteMember
);

module.exports = router;
