// Owner: Ahmad
// Technician availability windows: the technician records his own weekly
// windows, and the manager may also record or edit them for any technician.
const mongoose = require('mongoose');
const Technician = require('../models/Technician');
const Availability = require('../models/Availability');
const AppError = require('../utils/AppError');

const { isValidObjectId } = mongoose;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// Caller identity as a plain string ('' when absent) — works with both a
// Mongoose document (req.user) and a plain object produced by the auth
// middleware (auth.js), whatever shape it ends up having.
const currentUserId = (req) => String(req.user?._id || req.user?.id || '');

// Loads :id and turns "bad id" / "unknown id" into 400 / 404 before any
// permission or payload check runs.
const loadTechnician = async (id) => {
  if (!isValidObjectId(id)) throw new AppError('Invalid technician id', 400);
  const technician = await Technician.findById(id);
  if (!technician) throw new AppError('Technician not found', 404);
  return technician;
};

// manager, or the technician himself (self check is done in the controllers so
// that both GET and PUT enforce it identically)
const assertSelfOrManager = (req, technician) => {
  if (req.user?.role === 'manager') return;
  if (currentUserId(req) && currentUserId(req) === String(technician.userId)) return;
  throw new AppError('Forbidden: only the technician himself or a manager may do this', 403);
};

// Validates the whole payload in memory BEFORE any write:
// day 0..6, HH:mm format, from < to, no duplicate/overlapping slots per day.
const validateSlots = (raw) => {
  if (!Array.isArray(raw)) {
    throw new AppError('Body must be an array of slots [{ day, from, to }] or { slots: [...] }', 400);
  }
  const slots = raw.map((slot, i) => {
    if (!slot || typeof slot !== 'object' || Array.isArray(slot)) {
      throw new AppError(`slots[${i}] must be an object { day, from, to }`, 400);
    }
    const { day, from, to } = slot;
    if (!Number.isInteger(day) || day < 0 || day > 6) {
      throw new AppError(`slots[${i}].day must be an integer between 0 and 6`, 400);
    }
    if (typeof from !== 'string' || !HHMM_RE.test(from)) {
      throw new AppError(`slots[${i}].from must be a HH:mm string`, 400);
    }
    if (typeof to !== 'string' || !HHMM_RE.test(to)) {
      throw new AppError(`slots[${i}].to must be a HH:mm string`, 400);
    }
    if (from >= to) {
      throw new AppError(`slots[${i}]: from (${from}) must be earlier than to (${to})`, 400);
    }
    return { day, from, to };
  });

  // duplicates and overlaps share one check: sorting by `from` makes any slot
  // starting before the previous one ended an overlap (equal starts included)
  const byDay = new Map();
  for (const slot of slots) {
    const list = byDay.get(slot.day) || [];
    list.push(slot);
    byDay.set(slot.day, list);
  }
  for (const [day, list] of byDay) {
    list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
    for (let i = 1; i < list.length; i++) {
      if (list[i].from < list[i - 1].to) {
        throw new AppError(
          `Overlapping or duplicate slots on day ${day}: ` +
            `${list[i - 1].from}-${list[i - 1].to} and ${list[i].from}-${list[i].to}`,
          400,
        );
      }
    }
  }
  return slots;
};

class AvailabilityController {
  /** GET /api/technicians/:id/availability — manager or the technician himself. */
  static async get(req, res, next) {
    try {
      const technician = await loadTechnician(req.params.id);
      assertSelfOrManager(req, technician);
      const slots = await Availability.find({ technicianId: technician._id }).sort({ day: 1, from: 1 });
      res.json({ success: true, data: { technicianId: technician._id, slots }, message: 'OK' });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /api/technicians/:id/availability — manager or the technician himself.
   * Replace semantics: the whole weekly set is swapped, but only after the
   * complete payload validates, so a rejected request never loses old data.
   * An empty array clears the technician's availability.
   */
  static async replace(req, res, next) {
    try {
      const technician = await loadTechnician(req.params.id);
      assertSelfOrManager(req, technician);

      const raw = Array.isArray(req.body) ? req.body : req.body?.slots;
      const slots = validateSlots(raw).map((s) => ({ technicianId: technician._id, ...s }));

      // snapshot for compensation (a standalone MongoDB runs no transactions,
      // so a failed insert is undone by re-inserting the previous windows)
      const previous = await Availability.find({ technicianId: technician._id });

      await Availability.deleteMany({ technicianId: technician._id });
      let saved = [];
      if (slots.length > 0) {
        try {
          saved = await Availability.insertMany(slots);
        } catch (err) {
          if (previous.length > 0) await Availability.insertMany(previous).catch(() => {});
          throw err;
        }
      }
      saved.sort((a, b) => a.day - b.day || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));

      res.json({
        success: true,
        data: { technicianId: technician._id, slots: saved },
        message: 'Availability updated',
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = AvailabilityController;
