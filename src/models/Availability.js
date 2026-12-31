// Owner: Ahmad
const { Schema, model } = require('mongoose');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  technicianId: ref('Technician'),
  day: { type: Number, min: 0, max: 6, required: true },
  from: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  to: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
});

module.exports = model('Availability', schema);
