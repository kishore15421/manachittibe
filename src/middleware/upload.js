const multer = require('multer');

const storage = multer.memoryStorage();

const fileFilter = function (_req, file, cb) {
  if (file && file.mimetype && file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed'));
  }
};

const upload = multer({ storage, fileFilter });

module.exports = upload;
