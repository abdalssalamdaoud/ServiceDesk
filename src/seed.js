// Owner: Abd Alsalam.
//  WARNING: wipes the database in MONGO_URI:MONGO_URI=mongodb://127.0.0.1:27017/servicedesk
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const { STATUS, DEFAULT_DURATION_MS } = require('./utils/constants');

const names = ['User', 'ServiceType', 'Address', 'Technician', 'Availability', 'ServiceRequest',
  'Assignment', 'Attachment', 'StatusHistory', 'TechnicianReport', 'Rating'];
const M = Object.fromEntries(names.map((n) => [n, require(`./models/${n}`)]));

async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Seed is disabled in production');
  await connectDB();
  for (const m of Object.values(M)) {
    await m.deleteMany({});
    await m.syncIndexes();
  }

  const [manager, agent, c1, c2, t1, t2] = await M.User.create([
    { name: 'Manager', email: 'manager@test.local', role: 'manager' },
    { name: 'Agent', email: 'agent@test.local', role: 'customer_service' },
    { name: 'Customer One', email: 'c1@test.local' },
    { name: 'Customer Two', email: 'c2@test.local' },
    { name: 'Tech One', email: 't1@test.local', role: 'technician' },
    { name: 'Tech Two', email: 't2@test.local', role: 'technician' },
  ]);
  const types = await M.ServiceType.create([{ name: 'Electricity' }, { name: 'Plumbing' }, { name: 'Air Conditioning' }]);
  const techs = await M.Technician.create([
    { userId: t1._id, serviceTypeIds: [types[0]._id, types[2]._id] },
    { userId: t2._id, serviceTypeIds: [types[1]._id] },
  ]);
  await M.Availability.create(techs.flatMap((t) =>
    [0, 1, 2, 3, 4, 5, 6].map((day) => ({ technicianId: t._id, day, from: '08:00', to: '18:00' }))));
  const [a1, a2] = await M.Address.create([
    { customerId: c1._id, text: 'Homs, Al-Waer', lat: 34.74, lng: 36.68, geocodingStatus: 'success' },
    { customerId: c2._id, text: 'Homs, unknown street', geocodingStatus: 'failed' },
  ]);

  // one request for every status, with consistent history
  const flow = Object.values(STATUS).filter((s) => s !== STATUS.CANCELLED);
  const actor = (s, customer, techUser) => {
    if (s === STATUS.SUBMITTED || s === STATUS.COMPLETED) return customer;
    if (s === STATUS.UNDER_REVIEW || s === STATUS.ASSIGNED || s === STATUS.CANCELLED) return agent;
    return techUser;
  };

  for (const [i, status] of Object.values(STATUS).entries()) {
    const customer = i % 2 ? c2 : c1;
    const t = i % 2; // 0: electricity, 1: plumbing
    const techUser = t ? t2 : t1;
    const start = new Date(Date.UTC(2027, 0, 4 + i, 7, 0)); // 10:00 Damascus
    const request = await M.ServiceRequest.create({
      customerId: customer._id,
      serviceTypeId: types[t]._id,
      addressId: (i % 2 ? a2 : a1)._id,
      description: `Test request (${status})`,
      preferredAt: start,
      status,
      completedAt: status === STATUS.COMPLETED ? new Date() : undefined,
    });
    const path = status === STATUS.CANCELLED
      ? [STATUS.SUBMITTED, STATUS.CANCELLED]
      : flow.slice(0, flow.indexOf(status) + 1);
    for (const [j, to] of path.entries()) {
      await M.StatusHistory.create({
        requestId: request._id, from: j ? path[j - 1] : null, to,
        changedBy: actor(to, customer, techUser)._id,
      });
    }
    if (path.includes(STATUS.ASSIGNED)) {
      await M.Assignment.create({
        requestId: request._id, technicianId: techs[t]._id, assignedBy: agent._id,
        startAt: start, endAt: new Date(start.getTime() + DEFAULT_DURATION_MS),
      });
    }
    if (path.includes(STATUS.AWAITING_CONFIRMATION)) {
      await M.TechnicianReport.create({ requestId: request._id, technicianId: techs[t]._id, text: 'Work done' });
    }
    if (status === STATUS.COMPLETED) {
      await M.Rating.create({ requestId: request._id, customerId: customer._id, score: 5 });
    }
  }
  console.log('Seed done');
}

seed()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
