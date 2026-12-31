// Owner: Joudy
const { Schema, model } = require('mongoose');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  requestId: ref('ServiceRequest'),
  technicianId: ref('Technician'),
  assignedBy: ref('User'),
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  assignedAt: { type: Date, default: Date.now },
  unassignedAt: { type: Date, default: null },
});
// one active assignment per request
schema.index({ requestId: 1 }, { unique: true, partialFilterExpression: { unassignedAt: { $type: 'null' } } });
schema.index({ technicianId: 1, startAt: 1, endAt: 1 });

module.exports = model('Assignment', schema);
