// Owner: Mary
const { Schema, model } = require('mongoose');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  requestId: ref('ServiceRequest', { unique: true }),
  customerId: ref('User'),
  score: { type: Number, required: true, min: 1, max: 5 },
  comment: String,
}, { timestamps: { createdAt: true, updatedAt: false } });

module.exports = model('Rating', schema);
