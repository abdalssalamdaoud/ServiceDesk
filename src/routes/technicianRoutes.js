// Owner: Ahmad
// Mounted on /api/technicians (see the two app.use lines in src/app.js).
//
// Route table — role of the AUTHENTICATED caller (see middleware below):
//   POST   /                      manager create technician (201, creates User + profile)
//   GET    /                      manager, customer_service list (search/filter/sort/page)
//   GET    /available             manager, customer_service technicians free for a window
//   GET    /:id                   manager, customer_service single technician (404 if unknown)
//   PUT    /:id                   manager edit contact data / specialties / isActive
//   DELETE /:id                   manager logical delete (User.isActive = false)
//
// Query parameters:
//   GET /          q (name/email search), serviceTypeId, isActive=true|false,
//                  sort=name|-name|createdAt|-createdAt (default name),
//                  page (>=1, default 1), limit (1..100, default 20)
//   GET /available serviceTypeId, date OR from+to (ISO dates; default = now
//                  .. now + default duration), includeBusy=true, page, limit.
//                  Response data carries window { start, end } (ISO).
//                  Without includeBusy, technicians with an overlapping
//                  ACTIVE assignment are excluded.
//
// DELETE never removes documents: the linked User is deactivated so
// assignment/status/report history stays intact; reactivate with
// PUT /:id { "isActive": true }.
const router = require('express').Router();
const mongoose = require('mongoose');
const TechnicianController = require('../controllers/technicianController');
const User = require('../models/User');
const AppError = require('../utils/AppError');

// --- middleware resolution ---------------------------------------------------
// auth.js / role.js (owned by Mary) may still be placeholders. They are
// resolved at load time so these routes switch to her implementation with
// zero code changes as soon as it lands.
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

// TEMPORARY development fallback while auth.js is a placeholder: identify the
// caller with the header x-user-id (a seeded User._id). Never used in production.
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

const authorize =
  pick(tryRequire('../middlewares/role'), ['authorize', 'restrictTo', 'default']) ||
  ((...roles) => (req, res, next) => {
    if (!req.user) return next(new AppError('Authentication required', 401));
    if (roles.length && !roles.includes(req.user.role)) {
      return next(new AppError(`Forbidden: requires role ${roles.join(' or ')}`, 403));
    }
    next();
  });

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// --- routes ------------------------------------------------------------------
// GET /available is declared before GET /:id on purpose.

router.post('/', guard, authorize('manager'), wrap(TechnicianController.create));
router.get('/', guard, authorize('manager', 'customer_service'), wrap(TechnicianController.list));
router.get('/available', guard, authorize('manager', 'customer_service'), wrap(TechnicianController.listAvailable));
router.get('/:id', guard, authorize('manager', 'customer_service'), wrap(TechnicianController.getById));
router.put('/:id', guard, authorize('manager'), wrap(TechnicianController.update));
router.delete('/:id', guard, authorize('manager'), wrap(TechnicianController.remove));

module.exports = router;
