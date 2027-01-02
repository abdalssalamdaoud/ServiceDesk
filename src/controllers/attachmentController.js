// Owner: Joudy
const mongoose = require('mongoose');
const Attachment = require('../models/Attachment');
const {
  uploadRequestAttachments,
  deleteAttachmentById,
} = require('../services/uploadService');

const ALLOWED_STAGES = new Set(['problem', 'before', 'after']);

class AttachmentController {
  async uploadImages(req, res, next) {
    try {
      const { id: requestId } = req.params;
      const stage = req.body.stage || 'problem';

      if (!mongoose.Types.ObjectId.isValid(requestId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid requestId',
        });
      }

      if (!ALLOWED_STAGES.has(stage)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid stage. Allowed values: problem, before, after',
        });
      }

      const files = req.files || [];
      if (files.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Please attach at least one image',
        });
      }

      const uploadedBy = req.user?.id || req.user?._id || req.body.uploadedBy;
      if (!uploadedBy || !mongoose.Types.ObjectId.isValid(uploadedBy)) {
        return res.status(400).json({
          success: false,
          message: 'Valid uploadedBy user id is required',
        });
      }

      const { saved, failed } = await uploadRequestAttachments({
        files,
        requestId,
        uploadedBy,
        stage,
      });

      const statusCode = saved.length === 0 ? 500 : failed.length > 0 ? 207 : 201;

      return res.status(statusCode).json({
        success: saved.length > 0,
        message:
          failed.length === 0
            ? 'Images uploaded successfully'
            : 'Some images failed to upload',
        data: {
          saved,
          failed,
        },
      });
    } catch (error) {
      return next(error);
    }
  }

  async getRequestImages(req, res, next) {
    try {
      const { id: requestId } = req.params;
      const { stage } = req.query;

      if (!mongoose.Types.ObjectId.isValid(requestId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid requestId',
        });
      }

      const filter = { requestId };
      if (stage) {
        if (!ALLOWED_STAGES.has(stage)) {
          return res.status(400).json({
            success: false,
            message: 'Invalid stage filter',
          });
        }
        filter.stage = stage;
      }

      const attachments = await Attachment.find(filter).sort({ createdAt: -1 });

      return res.status(200).json({
        success: true,
        message: 'Attachments fetched successfully',
        data: attachments,
      });
    } catch (error) {
      return next(error);
    }
  }

  async deleteImage(req, res, next) {
    try {
      const { attachmentId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(attachmentId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid attachmentId',
        });
      }

      const deleted = await deleteAttachmentById(attachmentId);
      if (!deleted) {
        return res.status(404).json({
          success: false,
          message: 'Attachment not found',
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Attachment deleted successfully',
        data: deleted,
      });
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new AttachmentController();