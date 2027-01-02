// Owner: Ahmad
// Mounted on /api/technicians as well, so the paths here become
// GET/PUT /api/technicians/:id/availability (see src/app.js).
//
// Route table:
//   GET /:id/availability   manager or the technician himself
//                           -> { technicianId, slots: [{ day, from, to }] }
//   PUT /:id/availability   manager or the technician himself — REPLACE the
//                           whole weekly set (an empty array clears it).
//                           Body: raw array or { slots: [...] }.
//                           Every slot is validated first (day 0..6, HH:mm,
//                           from < to, no duplicate/overlap per day), so a 400
//                           response never loses the previous windows.
//
// The role gate (manager) AND the ownership check (the technician himself)
// are both enforced inside AvailabilityController, so GET and PUT behave
// identically: any authenticated non-manager who is not the owner gets 403.
const router = require('express').Router();
const mongoose = require('mongoose');
const AvailabilityController = require('../controllers/availabilityController');
const User = require('../models/User');
const AppError = require('../utils/AppError');

// --- middleware resolution (same strategy as technicianRoutes.js) -----------
const tryRequire = (path) => {
  try {
    return require(path);
  } catch {
    return null;
  }
};
const pick = (mod, names) => {
  if (typeof mod === 'function') return mod;
  if (mod && typeof mod === 'object') {
    for (const n of names) if (typeof mod[n] === 'function') return mod[n];
    if (typeof mod.default === 'function') return mod.default;
  }
  return null;
};

const authenticate = pick(tryRequire('../middlewares/auth'), ['authenticate', 'auth', 'default']);

// TEMPORARY development fallback while auth.js is a placeholder.
const devAuthenticate = (req, res, next) => {
  const id = req.headers['x-user-id'];
  if (!id || !mongoose.isValidObjectId(id)) {
    return next(new AppError('Authentication required (send x-user-id until auth middleware is ready)', 401));
  }
  User.findById(id)
    .then((user) => {
      if (!user) return next(new AppError('No user matches the x-user-id header', 401));
      req.user = user;
      next();
    })
    .catch(next);
};

if (!authenticate && process.env.NODE_ENV === 'production') {
  throw new Error('middlewares/auth.js exports no middleware; refusing to start in production');
}
const guard = authenticate || devAuthenticate;

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Role gate (manager) and ownership check are enforced inside
// AvailabilityController (see header), so GET and PUT behave identically:
// any authenticated non-manager who is not the owner gets 403 there.
router.get('/:id/availability', guard, wrap(AvailabilityController.get));
router.put('/:id/availability', guard, wrap(AvailabilityController.replace));

module.exports = router;
