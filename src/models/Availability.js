// Owner: Ahmad
// Weekly availability windows. One document = "the technician works on `day`
// from `from` until `to`".
//   day   : 0 = Sunday ... 6 = Saturday (JS Date#getDay convention)
//   from/to : 'HH:mm' 24h strings; always from < to. Stored as strings so
//             windows compare correctly with plain lexicographic comparison
//             ('08:00' < '18:00'), which the eligibility query relies on.
// API semantics: PUT /api/technicians/:id/availability REPLACES the whole
// weekly set (availabilityController validates every slot — day range,
// HH:mm format, from < to, no duplicate/overlapping slot per day — before
// touching this collection, so a rejected request never loses old windows).
// Indexed on { technicianId, day } because the eligibility check reads the
// covering slot for one technician on one weekday.
const { Schema, model } = require('mongoose');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  technicianId: ref('Technician'),
  day: { type: Number, min: 0, max: 6, required: true },
  from: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  to: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
});
// speeds up the availability half of the eligibility check
schema.index({ technicianId: 1, day: 1 });

module.exports = model('Availability', schema);
