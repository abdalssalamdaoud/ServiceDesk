// Owner: Joudy
const multer = require('multer');
const AppError = require('../utils/AppError');

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB max per file
const MAX_FILES_PER_STAGE = 5; // Max 5 images per stage
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

// Store uploads in memory to stream/upload directly to Cloudinary
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new AppError(
        'Unsupported image format. Allowed: jpg, png, webp',
        400
      ),
      false
    );
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_FILES_PER_STAGE,
  },
});

const uploadStageImages = upload.array('images', MAX_FILES_PER_STAGE);

const handleUploadImages = (req, res, next) => {
  uploadStageImages(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError('Image size must not exceed 5MB', 400));
      }
      if (
        err.code === 'LIMIT_FILE_COUNT' ||
        err.code === 'LIMIT_UNEXPECTED_FILE'
      ) {
        return next(
          new AppError('Maximum 5 images allowed per stage', 400)
        );
      }
      return next(new AppError(err.message, 400));
    }

    return next(err);
  });
};

module.exports = {
  upload,
  handleUploadImages,
};