const Alert = require('../models/Alert');
const socketService = require('./socketService');

const ALERT_TYPES = Object.freeze({
  TRIP_NOT_STARTED: 'TRIP_NOT_STARTED',
  SIGNAL_LOST: 'SIGNAL_LOST',
  GPS_OFF_EARLY: 'GPS_OFF_EARLY',
  PERMISSION_DENIED: 'PERMISSION_DENIED'
});

/**
 * Raises a driver monitoring alert idempotently.
 * If an active alert (open or acknowledged) with the same dedupKey exists, returns it without creating a duplicate.
 *
 * @param {Object} params
 * @param {string} params.type - One of ALERT_TYPES
 * @param {string|ObjectId} params.bus - Bus ID
 * @param {string|ObjectId} [params.route] - Route ID
 * @param {string|ObjectId} [params.shift] - Shift schedule ID
 * @param {string} [params.driverCodeRef] - Masked driver code / bus ID reference (never raw code)
 * @param {string} params.message - Human-readable alert summary
 * @param {string} [params.severity] - 'info', 'warning', or 'critical' (default 'warning')
 * @param {string} params.dedupKey - Unique key representing this incident state
 * @returns {Promise<Object>}
 */
async function raise({
  type,
  bus,
  route = null,
  shift = null,
  driverCodeRef = null,
  message,
  severity = 'warning',
  dedupKey
}) {
  if (!type || !bus || !message) {
    throw new Error('Alert type, bus, and message are required.');
  }

  // 1. Idempotency check: Return existing open or acknowledged alert for this dedupKey
  if (dedupKey) {
    const existing = await Alert.findOne({
      dedupKey,
      status: { $in: ['open', 'acknowledged'] }
    })
      .populate('bus', 'busNumber liveStatus')
      .populate('route', 'name displayName')
      .populate('shift');

    if (existing) {
      return { alert: existing, isNew: false };
    }
  }

  // 2. Create new alert
  const newAlert = new Alert({
    type,
    bus,
    route,
    shift,
    driverCodeRef,
    message,
    severity,
    status: 'open',
    dedupKey: dedupKey || null,
    // Set legacy fields for backwards-compatibility
    title: `[${type}] Bus Alert`,
    description: message
  });

  await newAlert.save();

  const populated = await Alert.findById(newAlert._id)
    .populate('bus', 'busNumber liveStatus')
    .populate('route', 'name displayName')
    .populate('shift');

  // 3. Emit on the admin-only socket channel
  socketService.emitAdminAlert('alert:raised', populated);

  // 4. Send Web Push to subscribed admin devices
  try {
    const pushNotificationService = require('./pushNotificationService');
    pushNotificationService.sendAdminAlertPush(populated).catch(() => {});
  } catch (err) {
    // Non-blocking
  }

  return { alert: populated, isNew: true };
}

/**
 * Acknowledges an active alert.
 *
 * @param {string|ObjectId} alertId
 * @param {string} adminIdentifier - ID or username of the acknowledging admin
 * @returns {Promise<Object>}
 */
async function acknowledge(alertId, adminIdentifier = 'admin') {
  const alert = await Alert.findById(alertId);
  if (!alert) {
    const error = new Error('Alert not found');
    error.status = 404;
    throw error;
  }

  if (alert.status === 'resolved') {
    const error = new Error('Cannot acknowledge an alert that is already resolved');
    error.status = 400;
    throw error;
  }

  alert.status = 'acknowledged';
  alert.acknowledgedAt = new Date();
  alert.acknowledgedBy = String(adminIdentifier);
  await alert.save();

  const populated = await Alert.findById(alert._id)
    .populate('bus', 'busNumber liveStatus')
    .populate('route', 'name displayName')
    .populate('shift');

  socketService.emitAdminAlert('alert:acknowledged', populated);

  return populated;
}

/**
 * Resolves an active or acknowledged alert.
 *
 * @param {string|ObjectId} alertId
 * @param {Object} options
 * @param {string} [options.resolvedReason='manual'] - 'manual' or 'auto'
 * @param {string} [options.adminIdentifier=null]
 * @returns {Promise<Object>}
 */
async function resolve(alertId, { resolvedReason = 'manual', adminIdentifier = null } = {}) {
  const alert = await Alert.findById(alertId);
  if (!alert) {
    const error = new Error('Alert not found');
    error.status = 404;
    throw error;
  }

  alert.status = 'resolved';
  alert.resolvedAt = new Date();
  alert.resolvedReason = ['manual', 'auto'].includes(resolvedReason) ? resolvedReason : 'manual';
  if (adminIdentifier && !alert.acknowledgedBy) {
    alert.acknowledgedBy = String(adminIdentifier);
  }
  await alert.save();

  const populated = await Alert.findById(alert._id)
    .populate('bus', 'busNumber liveStatus')
    .populate('route', 'name displayName')
    .populate('shift');

  socketService.emitAdminAlert('alert:resolved', populated);

  return populated;
}

/**
 * Lists alerts with pagination and filters (status, type, bus, date range).
 *
 * @param {Object} filters
 * @param {string} [filters.status]
 * @param {string} [filters.type]
 * @param {string|ObjectId} [filters.bus]
 * @param {Date|string} [filters.startDate]
 * @param {Date|string} [filters.endDate]
 * @param {number} [filters.page=1]
 * @param {number} [filters.limit=20]
 * @returns {Promise<Object>}
 */
async function list({
  status,
  type,
  bus,
  startDate,
  endDate,
  page = 1,
  limit = 20
} = {}) {
  const query = {};

  // Limit query to monitoring alerts (having a type field)
  query.type = { $exists: true, $ne: null };

  if (status) {
    query.status = status;
  }

  if (type) {
    query.type = type;
  }

  if (bus) {
    query.bus = bus;
  }

  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) {
      const s = new Date(startDate);
      if (!isNaN(s.getTime())) query.createdAt.$gte = s;
    }
    if (endDate) {
      const e = new Date(endDate);
      if (!isNaN(e.getTime())) query.createdAt.$lte = e;
    }
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [alerts, total] = await Promise.all([
    Alert.find(query)
      .populate('bus', 'busNumber liveStatus assignedRoute')
      .populate('route', 'name displayName')
      .populate('shift')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum),
    Alert.countDocuments(query)
  ]);

  return {
    alerts,
    pagination: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum)
    }
  };
}

module.exports = {
  ALERT_TYPES,
  raise,
  acknowledge,
  resolve,
  list
};
