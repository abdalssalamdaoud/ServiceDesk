// Shared contract: any change needs the leader's approval
const ROLES = ['manager', 'customer_service', 'technician', 'customer'];
const STATUS = Object.freeze({
  SUBMITTED: 'SUBMITTED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  ASSIGNED: 'ASSIGNED',
  ACCEPTED: 'ACCEPTED',
  ON_THE_WAY: 'ON_THE_WAY',
  IN_PROGRESS: 'IN_PROGRESS',
  AWAITING_CONFIRMATION: 'AWAITING_CONFIRMATION',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
});
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const STAGES = ['problem', 'before', 'after'];
const GEOCODING = ['pending', 'success', 'failed'];
const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000;
module.exports = { ROLES, STATUS, PRIORITIES, STAGES, GEOCODING, DEFAULT_DURATION_MS };
