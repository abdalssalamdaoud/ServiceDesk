// Owner: Joudy
const cloudinary = require('../config/cloudinary');
const Attachment = require('../models/Attachment');

function uploadBufferToCloudinary(buffer, folder) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }
        return resolve(result);
      }
    );

    stream.end(buffer);
  });
}

async function uploadRequestAttachments({ files, requestId, uploadedBy, stage }) {
  if (!Array.isArray(files) || files.length === 0) {
    return { saved: [], failed: [] };
  }

  const folder = `servicedesk/requests/${requestId}/${stage}`;
  const saved = [];
  const failed = [];

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const fileName = file.originalname || `file_${i}`;

    try {
      const result = await uploadBufferToCloudinary(file.buffer, folder);

      const doc = await Attachment.create({
        requestId,
        uploadedBy,
        url: result.secure_url,
        cloudinaryPublicId: result.public_id,
        stage,
      });

      saved.push(doc);
    } catch (error) {
      failed.push({
        fileName,
        index: i,
        message: error.message || 'Upload failed',
      });
    }
  }

  return { saved, failed };
}

async function deleteAttachmentById(attachmentId) {
  const attachment = await Attachment.findById(attachmentId);
  if (!attachment) {
    return null;
  }

  await cloudinary.uploader.destroy(attachment.cloudinaryPublicId);
  await attachment.deleteOne();
  return attachment;
}

module.exports = {
  uploadBufferToCloudinary,
  uploadRequestAttachments,
  deleteAttachmentById,
};