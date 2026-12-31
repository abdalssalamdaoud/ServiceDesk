// Owner: Ahmad
const { Schema, model } = require('mongoose');
const { GEOCODING } = require('../utils/constants');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  customerId: ref('User'),
  text: { type: String, required: true, trim: true },
  lat: Number,
  lng: Number,
  geocodingStatus: { type: String, enum: GEOCODING, default: 'pending' },
});

module.exports = model('Address', schema);
