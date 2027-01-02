// Owner: Joudy
const express = require('express');
const router = express.Router({ mergeParams: true });

const attachmentController = require('../controllers/attachmentController');
const { handleUploadImages} = require('../middlewares/upload');

router.post(
   '/:id/images',
   handleUploadImages,
   attachmentController.uploadImages
);

router.get('/:id/images', attachmentController.getRequestImages);

router.delete('/images/:attachmentId', attachmentController.deleteImage);

module.exports = router;