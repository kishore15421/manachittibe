const express = require('express');
const auth = require('../middleware/auth');
const upload = require('../middleware/upload');
const userController = require('../controllers/user.controller');

const router = express.Router();

router.post('/:id/photo', auth, upload.single('photo'), userController.uploadPhoto);

module.exports = router;
