// Owner: Ahmad
// Technician profile — exactly one document per technician, created together
// with its linked User (role: 'technician') by POST /api/technicians.
// Fields:
//   userId         -> the login account; UNIQUE, so one account can never back
//                     two profiles.
//   serviceTypeIds -> the specialties. Empty array = qualified for nothing.
// Business rules this model supports:
//   - specialties are edited only by the manager (PUT /api/technicians/:id)
//   - they drive both halves of the eligibility rule "no assignment outside
//     the specialty": GET /api/technicians/available filters on this list and
//     TechnicianController.checkEligibility() verifies the assignment's
//     serviceType against it.
// Deactivation is LOGICAL and lives on the User (isActive=false), never here,
// so assignment/status/report history that references this id stays intact.
const { Schema, model } = require('mongoose');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  userId: ref('User', { unique: true }),
  serviceTypeIds: [ref('ServiceType')],
});
// speeds up the specialty half of the eligibility check (GET /api/technicians/available)
schema.index({ serviceTypeIds: 1 });

module.exports = model('Technician', schema);
