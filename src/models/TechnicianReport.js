// Owner: Abdu Alsalam
const { Schema, model } = require('mongoose');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  requestId: ref('ServiceRequest'),
  technicianId: ref('Technician'),
  text: { type: String, required: true, trim: true },
  extraWork: String,
  customerApproved: { type: Boolean, default: false },
  approvedAt: Date,
  submittedAt: { type: Date, default: Date.now },
});
schema.index({ requestId: 1, technicianId: 1 }, { unique: true });

module.exports = model('TechnicianReport', schema);
