// Owner: Joudy
const { Schema, model } = require('mongoose');
const { STAGES } = require('../utils/constants');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  requestId: ref('ServiceRequest'),
  uploadedBy: ref('User'),
  url: { type: String, required: true },
  cloudinaryPublicId: { type: String, required: true },
  stage: { type: String, enum: STAGES, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

module.exports = model('Attachment', schema);
