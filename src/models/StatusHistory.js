// Owner: Abd Alsalam
const { Schema, model } = require('mongoose');
const { STATUS } = require('../utils/constants');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  requestId: ref('ServiceRequest'),
  from: { type: String, enum: [...Object.values(STATUS), null], default: null },
  to: { type: String, enum: Object.values(STATUS), required: true },
  changedBy: ref('User'),
}, { timestamps: { createdAt: true, updatedAt: false } });

module.exports = model('StatusHistory', schema);
