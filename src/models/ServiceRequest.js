// Owner: Ahmad
const { Schema, model } = require('mongoose');
const { PRIORITIES, STATUS } = require('../utils/constants');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  customerId: ref('User'),
  serviceTypeId: ref('ServiceType'),
  addressId: ref('Address'),
  description: { type: String, required: true, trim: true },
  preferredAt: { type: Date, required: true },
  priority: { type: String, enum: PRIORITIES, default: 'NORMAL' },
  status: { type: String, enum: Object.values(STATUS), default: STATUS.SUBMITTED },
  completedAt: Date,
}, { timestamps: true });

module.exports = model('ServiceRequest', schema);
