// Owner: Ahmad
// Technicians CRUD + the shared specialty/availability eligibility check.
// Business rules enforced by this file:
//   1. Only the manager creates / edits / deactivates technicians.
//   2. Availability windows are recorded by the technician himself (the manager
//      may also record them on his behalf) — see availabilityController.js.
//   3. "No assignment outside the specialty" and "no assignment to an
//      unavailable technician" are enforced in ONE place: checkEligibility().
//      The assignment and reassignment flows MUST call it instead of
//      re-implementing the rules.
const mongoose = require('mongoose');
const User = require('../models/User');
const Technician = require('../models/Technician');
const Availability = require('../models/Availability');
const ServiceType = require('../models/ServiceType');
const Assignment = require('../models/Assignment');
const AppError = require('../utils/AppError');
const { DEFAULT_DURATION_MS } = require('../utils/constants');

const { isValidObjectId } = mongoose;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SORT_KEYS = ['name', '-name', 'createdAt', '-createdAt'];
const USER_PUBLIC_FIELDS = 'name email phone role isActive';

// --- small helpers -----------------------------------------------------------

// 'HH:mm' of a Date in SERVER-LOCAL time — the same convention Availability
// windows are stored in, so comparisons stay consistent (Asia/Baghdad).
const hhmm = (d) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// One weekly weekday slot can only cover a window that stays inside a single
// calendar day; windows crossing midnight are rejected with 400 everywhere.
const crossesMidnight = (start, end) => start.toDateString() !== end.toDateString();

// Escapes user input before building a RegExp for the q= search filter.
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// page/limit parsing shared by GET / and GET /available: integers only,
// page >= 1, limit 1..100, defaults 1/20. Throws 400 on anything else.
const parsePagination = (query) => {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) throw new AppError('page must be a positive integer', 400);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError('limit must be an integer between 1 and 100', 400);
  }
  return { page, limit };
};

// In-memory page slice (pagination happens after sorting, so it must run on
// the full array; see the list() comment below).
const pageSlice = (items, page, limit) => items.slice((page - 1) * limit, page * limit);

// Shared response shape for every paginated endpoint.
const paged = (items, total, page, limit) => ({
  items,
  total,
  page,
  limit,
  totalPages: Math.ceil(total / limit),
});

// 200 with an empty page instead of 404 when a filter matches nothing.
const emptyPage = (page, limit) => paged([], 0, page, limit);

// Validates serviceTypeIds: non-empty array of ids that exist and are active.
// Returns the de-duplicated id list as strings.
const assertServiceTypes = async (value) => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new AppError('serviceTypeIds must be a non-empty array', 400);
  }
  const ids = [...new Set(value.map(String))];
  if (ids.some((id) => !isValidObjectId(id))) {
    throw new AppError('serviceTypeIds contains an invalid id', 400);
  }
  const found = await ServiceType.find({ _id: { $in: ids }, isActive: true }).select('_id');
  if (found.length !== ids.length) {
    const foundSet = new Set(found.map((f) => String(f._id)));
    const missing = ids.filter((id) => !foundSet.has(id));
    throw new AppError(`Unknown or inactive serviceTypeId: ${missing.join(', ')}`, 400);
  }
  return ids;
};

// Slots that fully cover [start, end] on the start day. Returns null when the
// window crosses midnight: one week-day slot can never cover that, and such a
// window is rejected upstream with 400 (see listAvailable and checkEligibility).
const findCoveringSlots = async (technicianIds, start, end) => {
  if (crossesMidnight(start, end)) return null;
  return Availability.find({
    technicianId: { $in: technicianIds },
    day: start.getDay(),
    from: { $lte: hhmm(start) },
    to: { $gte: hhmm(end) },
  });
};

// Response projection shared by list endpoints: joins the populated user and
// specialties into one flat item (and includes the covering slot when there
// is one), so list and available return the same shape.
const toPublicItem = (technician, slot) => ({
  technicianId: technician._id,
  name: technician.userId?.name,
  email: technician.userId?.email,
  phone: technician.userId?.phone ?? null,
  isActive: technician.userId?.isActive,
  serviceTypes: technician.serviceTypeIds.map((s) => ({
    serviceTypeId: s._id,
    name: s.name,
  })),
  ...(slot ? { slot: { day: slot.day, from: slot.from, to: slot.to } } : {}),
});

// --- controller ---------------------------------------------------------------

class TechnicianController {
  /** POST /api/technicians — manager only. */
  static async create(req, res, next) {
    try {
      const { name, email, phone, serviceTypeIds } = req.body || {};
      if (!name || typeof name !== 'string' || !name.trim()) {
        throw new AppError('name is required', 400);
      }
      if (!email || typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
        throw new AppError('A valid email is required', 400);
      }
      const ids = await assertServiceTypes(serviceTypeIds);
      const normalizedEmail = email.trim().toLowerCase();

      const existing = await User.findOne({ email: normalizedEmail });
      if (existing) throw new AppError('Email already in use', 409);

      // Validate-first, then write both documents; compensate by deleting the
      // user if the technician profile cannot be created (a standalone
      // MongoDB runs no transactions, so partial writes are undone manually).
      let user;
      try {
        user = await User.create({
          name: name.trim(),
          email: normalizedEmail,
          phone: phone == null || phone === '' ? undefined : String(phone),
          role: 'technician',
        });
      } catch (err) {
        if (err && err.code === 11000) throw new AppError('Email already in use', 409);
        throw err;
      }

      let technician;
      try {
        technician = await Technician.create({ userId: user._id, serviceTypeIds: ids });
      } catch (err) {
        await User.deleteOne({ _id: user._id }).catch(() => {});
        throw err;
      }

      await technician.populate([
        { path: 'userId', select: USER_PUBLIC_FIELDS },
        { path: 'serviceTypeIds' },
      ]);
      res.status(201).json({ success: true, data: technician, message: 'Technician created' });
    } catch (err) {
      next(err);
    }
  }

  /** GET /api/technicians — manager + customer_service (the agent needs the list
   *  to run the eligibility check while assigning). Search/filter/sort/page. */
  static async list(req, res, next) {
    try {
      const { q, serviceTypeId, isActive, sort } = req.query;
      const { page, limit } = parsePagination(req.query);

      const key = sort === undefined ? 'name' : String(sort);
      if (!SORT_KEYS.includes(key)) {
        throw new AppError(`sort must be one of: ${SORT_KEYS.join(', ')}`, 400);
      }

      // 1) resolve candidate technicians through their user documents
      const userFilter = { role: 'technician' };
      if (isActive === 'true') userFilter.isActive = true;
      else if (isActive === 'false') userFilter.isActive = false;
      else if (isActive !== undefined) throw new AppError('isActive must be "true" or "false"', 400);
      if (q !== undefined && String(q).trim() !== '') {
        const rx = new RegExp(escapeRegExp(String(q).trim()), 'i');
        userFilter.$or = [{ name: rx }, { email: rx }];
      }
      const users = await User.find(userFilter).select('_id');
      if (users.length === 0) return res.json({ success: true, data: emptyPage(page, limit), message: 'OK' });

      const technicianFilter = { userId: { $in: users.map((u) => u._id) } };
      if (serviceTypeId !== undefined) {
        if (!isValidObjectId(serviceTypeId)) throw new AppError('Invalid serviceTypeId', 400);
        technicianFilter.serviceTypeIds = serviceTypeId;
      }

      let technicians = await Technician.find(technicianFilter)
        .populate({ path: 'userId', select: USER_PUBLIC_FIELDS })
        .populate({ path: 'serviceTypeIds' });

      // 2) sort in memory (name lives on the user document)
      const dir = key.startsWith('-') ? -1 : 1;
      const field = key.replace(/^-/, '');
      technicians.sort((a, b) => {
        if (field === 'name') {
          return String(a.userId?.name || '').localeCompare(String(b.userId?.name || '')) * dir;
        }
        const av = a.userId?.createdAt ? new Date(a.userId.createdAt).getTime() : 0;
        const bv = b.userId?.createdAt ? new Date(b.userId.createdAt).getTime() : 0;
        return (av - bv) * dir;
      });

      const total = technicians.length;
      const items = pageSlice(technicians, page, limit).map((t) => toPublicItem(t));
      res.json({ success: true, data: paged(items, total, page, limit), message: 'OK' });
    } catch (err) {
      next(err);
    }
  }

  /** GET /api/technicians/available — manager + customer_service.
   *  Qualified (optional specialty) + available (covering weekly slot) and,
   *  unless includeBusy=true, free of any overlapping active assignment. */
  static async listAvailable(req, res, next) {
    try {
      const { page, limit } = parsePagination(req.query);
      const { serviceTypeId } = req.query;

      // resolve the requested window (default: now → now + DEFAULT_DURATION_MS)
      let start;
      let end;
      if (req.query.from !== undefined) {
        start = new Date(req.query.from);
        if (isNaN(start)) throw new AppError('Invalid "from" date', 400);
        end = req.query.to !== undefined ? new Date(req.query.to) : new Date(start.getTime() + DEFAULT_DURATION_MS);
        if (isNaN(end)) throw new AppError('Invalid "to" date', 400);
      } else {
        start = req.query.date !== undefined ? new Date(req.query.date) : new Date();
        if (isNaN(start)) throw new AppError('Invalid "date" value', 400);
        end = new Date(start.getTime() + DEFAULT_DURATION_MS);
      }
      if (end <= start) throw new AppError('"to" must be later than "from"', 400);
      if (crossesMidnight(start, end)) {
        throw new AppError('The requested window crosses midnight and cannot be covered by one availability day', 400);
      }
      if (serviceTypeId !== undefined && !isValidObjectId(serviceTypeId)) {
        throw new AppError('Invalid serviceTypeId', 400);
      }

      // active technician users
      const users = await User.find({ role: 'technician', isActive: true }).select('_id');
      if (users.length === 0) return res.json({ success: true, data: emptyPage(page, limit), message: 'OK' });

      const technicianFilter = { userId: { $in: users.map((u) => u._id) } };
      if (serviceTypeId !== undefined) technicianFilter.serviceTypeIds = serviceTypeId;
      let technicians = await Technician.find(technicianFilter)
        .populate({ path: 'userId', select: USER_PUBLIC_FIELDS })
        .populate({ path: 'serviceTypeIds' });
      if (technicians.length === 0) return res.json({ success: true, data: emptyPage(page, limit), message: 'OK' });

      // covering weekly slot (single batched query)
      const slots = await findCoveringSlots(technicians.map((t) => t._id), start, end);
      if (slots === null) throw new AppError('The requested window crosses midnight and cannot be covered by one availability day', 400);
      const slotByTechnician = new Map(slots.map((s) => [String(s.technicianId), s]));
      technicians = technicians.filter((t) => slotByTechnician.has(String(t._id)));
      if (technicians.length === 0) return res.json({ success: true, data: emptyPage(page, limit), message: 'OK' });

      // exclude technicians busy with an overlapping active assignment
      const includeBusy = String(req.query.includeBusy) === 'true';
      if (!includeBusy) {
        const busy = await Assignment.find({
          technicianId: { $in: technicians.map((t) => t._id) },
          unassignedAt: null,
          startAt: { $lt: end },
          endAt: { $gt: start },
        }).select('technicianId');
        const busyIds = new Set(busy.map((a) => String(a.technicianId)));
        technicians = technicians.filter((t) => !busyIds.has(String(t._id)));
      }

      const total = technicians.length;
      const items = pageSlice(technicians, page, limit).map((t) =>
        toPublicItem(t, slotByTechnician.get(String(t._id))),
      );
      res.json({
        success: true,
        data: {
          ...paged(items, total, page, limit),
          window: { start: start.toISOString(), end: end.toISOString() },
        },
        message: 'OK',
      });
    } catch (err) {
      next(err);
    }
  }

  /** GET /api/technicians/:id — manager + customer_service. */
  static async getById(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidObjectId(id)) throw new AppError('Invalid technician id', 400);
      const technician = await Technician.findById(id)
        .populate({ path: 'userId', select: USER_PUBLIC_FIELDS })
        .populate({ path: 'serviceTypeIds' });
      if (!technician) throw new AppError('Technician not found', 404);
      res.json({ success: true, data: technician, message: 'OK' });
    } catch (err) {
      next(err);
    }
  }

  /** PUT /api/technicians/:id — manager only. Edits contact data, specialties
   *  and isActive (the undo path for the logical delete). role is immutable. */
  static async update(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidObjectId(id)) throw new AppError('Invalid technician id', 400);
      const technician = await Technician.findById(id);
      if (!technician) throw new AppError('Technician not found', 404);
      const user = await User.findById(technician.userId);
      if (!user) throw new AppError('Technician user record not found', 404);

      const body = req.body || {};
      if (body.role !== undefined) throw new AppError('role cannot be changed', 400);

      // validate EVERYTHING before the first write (validate-first: with no
      // transactions available, a rejected request must not leave half-written
      // data behind)
      const nextName = body.name === undefined ? user.name : body.name;
      if (!nextName || typeof nextName !== 'string' || !nextName.trim()) {
        throw new AppError('name must be a non-empty string', 400);
      }
      let nextEmail = user.email;
      if (body.email !== undefined) {
        if (typeof body.email !== 'string' || !EMAIL_RE.test(body.email.trim())) {
          throw new AppError('A valid email is required', 400);
        }
        nextEmail = body.email.trim().toLowerCase();
        const duplicate = await User.findOne({ email: nextEmail, _id: { $ne: user._id } });
        if (duplicate) throw new AppError('Email already in use', 409);
      }
      const nextPhone = body.phone === undefined ? user.phone : (body.phone == null || body.phone === '' ? null : String(body.phone));
      if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
        throw new AppError('isActive must be a boolean', 400);
      }
      const nextIsActive = body.isActive === undefined ? user.isActive : body.isActive;
      let nextServiceTypeIds = technician.serviceTypeIds;
      if (body.serviceTypeIds !== undefined) {
        nextServiceTypeIds = await assertServiceTypes(body.serviceTypeIds);
      }

      // snapshot for compensation if the second write fails
      const userSnapshot = { name: user.name, email: user.email, phone: user.phone, isActive: user.isActive };
      const technicianSnapshot = [...technician.serviceTypeIds];

      user.name = nextName.trim();
      user.email = nextEmail;
      user.phone = nextPhone;
      user.isActive = nextIsActive;
      technician.serviceTypeIds = nextServiceTypeIds;

      try {
        await user.save();
        await technician.save();
      } catch (err) {
        await User.updateOne({ _id: user._id }, userSnapshot).catch(() => {});
        await Technician.updateOne({ _id: technician._id }, { serviceTypeIds: technicianSnapshot }).catch(() => {});
        if (err && err.code === 11000) throw new AppError('Email already in use', 409);
        throw err;
      }

      await technician.populate([
        { path: 'userId', select: USER_PUBLIC_FIELDS },
        { path: 'serviceTypeIds' },
      ]);
      res.json({ success: true, data: technician, message: 'Technician updated' });
    } catch (err) {
      next(err);
    }
  }

  /** DELETE /api/technicians/:id — manager only. Logical delete: the user is
   *  deactivated so assignment/status/report history stays intact. */
  static async remove(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidObjectId(id)) throw new AppError('Invalid technician id', 400);
      const technician = await Technician.findById(id);
      if (!technician) throw new AppError('Technician not found', 404);
      const user = await User.findById(technician.userId);
      if (!user) throw new AppError('Technician user record not found', 404);

      const alreadyInactive = user.isActive === false;
      if (!alreadyInactive) {
        user.isActive = false;
        await user.save();
      }
      res.json({
        success: true,
        data: { technicianId: technician._id, userId: user._id, isActive: false },
        message: alreadyInactive ? 'Technician was already deactivated' : 'Technician deactivated',
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * Single source of truth for "is this technician eligible for this job?".
   * Used by GET /api/technicians/available and — by contract — by the
   * assignment and reassignment flows, which must call it instead of
   * re-implementing the eligibility rules.
   *
   * @param {object}   p
   * @param {string}   p.technicianId
   * @param {string}  [p.serviceTypeId] when given, the specialty is verified
   * @param {Date|string} p.startAt
   * @param {Date|string} p.endAt
   * @returns {Promise<{ok:true, technician:object, slot:object} |
   *                   {ok:false, reason:string}>}
   */
  static async checkEligibility({ technicianId, serviceTypeId, startAt, endAt } = {}) {
    if (!isValidObjectId(technicianId)) return { ok: false, reason: 'Invalid technician id' };
    const start = new Date(startAt);
    const end = new Date(endAt);
    if (isNaN(start) || isNaN(end)) return { ok: false, reason: 'Invalid time window' };
    if (end <= start) return { ok: false, reason: 'Time window must end after it starts' };
    if (crossesMidnight(start, end)) {
      return { ok: false, reason: 'Time window crosses midnight and cannot be covered by one availability day' };
    }

    const technician = await Technician.findById(technicianId)
      .populate({ path: 'userId', select: USER_PUBLIC_FIELDS });
    if (!technician) return { ok: false, reason: 'Technician not found' };
    if (!technician.userId || technician.userId.isActive === false) {
      return { ok: false, reason: 'Technician is not active' };
    }

    if (serviceTypeId !== undefined && serviceTypeId !== null) {
      if (!isValidObjectId(serviceTypeId)) return { ok: false, reason: 'Invalid service type id' };
      const qualified = technician.serviceTypeIds.some((sid) => String(sid) === String(serviceTypeId));
      if (!qualified) return { ok: false, reason: 'Technician is not qualified for this service type' };
    }

    const [slot] = await findCoveringSlots([technician._id], start, end);
    if (!slot) return { ok: false, reason: 'Technician is not available in the requested time window' };

    const conflict = await Assignment.findOne({
      technicianId: technician._id,
      unassignedAt: null,
      startAt: { $lt: end },
      endAt: { $gt: start },
    });
    if (conflict) return { ok: false, reason: 'Technician has a conflicting active assignment' };

    return { ok: true, technician, slot };
  }
}

module.exports = TechnicianController;
