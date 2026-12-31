// Owner: Ahmad
const { Schema, model } = require('mongoose');

const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, required: true, ...extra });

const schema = new Schema({
  userId: ref('User', { unique: true }),
  serviceTypeIds: [ref('ServiceType')],
});

module.exports = model('Technician', schema);
