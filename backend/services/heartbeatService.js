/**
 * Heartbeat & Last-Seen In-Memory Tracking Service
 * Tracks driver-reported client status, last ping time, position, and trip state.
 * Real driver sessions are strictly distinguished from simulated and replay buses.
 */

const busHeartbeats = new Map();

function normalizeClientStatus(status) {
  if (!status || typeof status !== 'string') return 'ok';
  const clean = status.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (['permission_denied', 'position_unavailable', 'timeout', 'ok'].includes(clean)) {
    return clean;
  }
  return 'ok';
}

/**
 * Records a verified driver location ping.
 *
 * @param {Object} bus - Bus mongoose document or { _id, busNumber }
 * @param {Object} ping - Location ping details
 * @param {string} [clientStatus='ok'] - Reported client status
 */
function recordDriverPing(bus, ping, clientStatus = 'ok') {
  if (!bus || !bus._id) return;

  const busId = bus._id.toString();
  const existing = busHeartbeats.get(busId) || {
    busId,
    busNumber: bus.busNumber,
    tripState: 'active',
    isRealDriver: true
  };

  const pingTime = ping.deviceTimestamp ? new Date(ping.deviceTimestamp) : new Date();

  const state = {
    ...existing,
    busId,
    busNumber: bus.busNumber,
    lastPingTime: pingTime,
    lastKnownPosition: {
      latitude: ping.latitude,
      longitude: ping.longitude,
      speed: ping.speed !== undefined ? ping.speed : 0,
      heading: ping.heading !== undefined ? ping.heading : 0,
      accuracy: ping.accuracy !== undefined ? ping.accuracy : null,
      altitude: ping.altitude !== undefined ? ping.altitude : null,
      timestamp: pingTime
    },
    clientStatus: normalizeClientStatus(clientStatus),
    tripState: 'active',
    isRealDriver: true, // Only genuine driver phone sessions update this flag
    driverCodeRef: bus._id.toString(),
    updatedAt: new Date()
  };

  busHeartbeats.set(busId, state);
  return state;
}

/**
 * Records a driver client status update (e.g. permission denied, timeout).
 *
 * @param {Object} bus
 * @param {string} status
 */
function recordDriverStatus(bus, status) {
  if (!bus || !bus._id) return;

  const busId = bus._id.toString();
  const existing = busHeartbeats.get(busId) || {
    busId,
    busNumber: bus.busNumber,
    tripState: 'not_started',
    lastKnownPosition: null,
    isRealDriver: true
  };

  const state = {
    ...existing,
    busId,
    busNumber: bus.busNumber,
    clientStatus: normalizeClientStatus(status),
    isRealDriver: true,
    lastPingTime: new Date(),
    updatedAt: new Date()
  };

  busHeartbeats.set(busId, state);
  return state;
}

/**
 * Records trip start by a real driver.
 */
function recordTripStart(bus, trip) {
  if (!bus || !bus._id) return;

  const busId = bus._id.toString();
  const existing = busHeartbeats.get(busId) || {};

  const state = {
    ...existing,
    busId,
    busNumber: bus.busNumber,
    activeTripId: trip._id ? trip._id.toString() : null,
    tripState: 'active',
    clientStatus: existing.clientStatus || 'ok',
    isRealDriver: true,
    lastPingTime: new Date(),
    updatedAt: new Date()
  };

  busHeartbeats.set(busId, state);
  return state;
}

/**
 * Records trip end.
 */
function recordTripEnd(bus, trip) {
  if (!bus || !bus._id) return;

  const busId = bus._id.toString();
  const existing = busHeartbeats.get(busId) || {};

  const state = {
    ...existing,
    busId,
    busNumber: bus.busNumber,
    activeTripId: null,
    tripState: 'ended',
    updatedAt: new Date()
  };

  busHeartbeats.set(busId, state);
  return state;
}

/**
 * Retrieves the tracking state for a single bus.
 */
function getBusHeartbeat(busId) {
  if (!busId) return null;
  return busHeartbeats.get(busId.toString()) || null;
}

/**
 * Retrieves all heartbeats belonging to real driver sessions only.
 * Excludes simulator and replay buses.
 */
function getAllRealDriverHeartbeats() {
  const list = [];
  for (const [, state] of busHeartbeats.entries()) {
    if (state.isRealDriver === true) {
      list.push({ ...state });
    }
  }
  return list;
}

/**
 * Resets tracking map (primarily for unit tests).
 */
function clear() {
  busHeartbeats.clear();
}

module.exports = {
  recordDriverPing,
  recordDriverStatus,
  recordTripStart,
  recordTripEnd,
  getBusHeartbeat,
  getAllRealDriverHeartbeats,
  normalizeClientStatus,
  clear
};
