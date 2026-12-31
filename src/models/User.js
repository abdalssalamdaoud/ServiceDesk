// Owner: Mary
const { Schema, model } = require('mongoose');
const { ROLES } = require('../utils/constants');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  googleId: { type: String, unique: true, sparse: true },
  phone: String,
  role: { type: String, enum: ROLES, default: 'customer' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = model('User', schema);
