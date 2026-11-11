/**
 * Server Watchdog Service for Driver Monitoring.
 * Evaluates active shifts for real-driver buses and raises/resolves alerts.
 */

const Shift = require('../models/Shift');
const Trip = require('../models/Trip');
const Bus = require('../models/Bus');
const Alert = require('../models/Alert');
const alertService = require('./alertService');
const heartbeatService = require('./heartbeatService');
const socketService = require('./socketService');
const monitoringConfig = require('../config/monitoringConfig');
const { evaluateWatchdogDecision } = require('../utils/watchdogDecision');

let intervalId = null;
let serverStartedAt = Date.now();

/**
 * Rebuilds state from MongoDB upon server startup.
 * Prevents loss of tracking state across server restarts.
 */
async function rebuildStateFromDatabase() {
  try {
    const activeDriverTrips = await Trip.find({
      status: 'active',
      source: 'driver-phone'
    }).populate('bus');

    for (const trip of activeDriverTrips) {
      if (!trip.bus) continue;

      heartbeatService.recordDriverPing(
        trip.bus,
        {
          latitude: trip.lastLocation?.latitude || 12.3086,
          longitude: trip.lastLocation?.longitude || 76.6531,
          speed: trip.lastLocation?.speed || 0,
          heading: trip.lastLocation?.heading || 0,
          accuracy: trip.lastLocation?.accuracy || 10,
          deviceTimestamp: trip.lastPingTime || trip.startTime
        },
        'ok'
      );

      heartbeatService.recordTripStart(trip.bus, trip);
      console.log(`[Watchdog Startup] Rebuilt active driver trip state for Bus ${trip.bus.busNumber} (Trip ${trip._id})`);
    }
  } catch (error) {
    console.error('[Watchdog Startup Error] Failed to rebuild state from database:', error);
  }
}

/**
 * Runs a single evaluation cycle across all active shifts.
 *
 * @param {Date} [customNow=null] - Optional override for testing
 */
async function runEvaluationCycle(customNow = null) {
  const now = customNow || new Date();
  const startupGraceRemainingMs = Math.max(
    0,
    (monitoringConfig.STARTUP_GRACE_SECONDS * 1000) - (Date.now() - serverStartedAt)
  );
  const isStartupGraceActive = startupGraceRemainingMs > 0;

  try {
    // 1. Fetch active shift schedules
    const activeShifts = await Shift.find({ active: true })
      .populate('bus', 'busNumber liveStatus assignedRoute')
      .populate('route', 'name displayName');

    if (activeShifts.length === 0) return;

    // 2. Fetch currently open monitoring alerts
    const openAlerts = await Alert.find({
      status: { $in: ['open', 'acknowledged'] },
      type: { $exists: true, $ne: null }
    });

    for (const shift of activeShifts) {
      if (!shift.bus) continue;

      const busId = shift.bus._id.toString();
      const busState = heartbeatService.getBusHeartbeat(busId);

      // Evaluate pure decision function
      const { alertsToRaise, alertsToResolve } = evaluateWatchdogDecision({
        now,
        shift,
        busState,
        config: monitoringConfig,
        openAlerts: openAlerts.filter(a => a.bus && a.bus.toString() === busId),
        isStartupGraceActive
      });

      // 3. Process alerts to raise
      for (const alertData of alertsToRaise) {
        try {
          const { alert, isNew } = await alertService.raise(alertData);
          if (isNew) {
            console.warn(`[Watchdog Alert Raised] Type: ${alert.type} | Bus: ${shift.bus.busNumber} | ${alert.message}`);
          }
        } catch (raiseErr) {
          console.error('[Watchdog Alert Raise Error]:', raiseErr);
        }
      }

      // 4. Process alerts to auto-resolve
      for (const resData of alertsToResolve) {
        try {
          const resolved = await alertService.resolve(resData.alertId, {
            resolvedReason: 'auto',
            adminIdentifier: 'system-watchdog'
          });

          // Emit short recovered notice on the admin socket channel
          socketService.emitAdminAlert('alert:recovered', {
            alertId: resolved._id,
            busId: resolved.bus?._id || resolved.bus,
            busNumber: shift.bus.busNumber,
            type: resolved.type,
            reason: resData.note || 'Condition cleared',
            recoveredAt: resolved.resolvedAt
          });

          console.log(`[Watchdog Alert Auto-Resolved] Type: ${resolved.type} | Bus: ${shift.bus.busNumber} | Reason: ${resData.note}`);
        } catch (resErr) {
          console.error('[Watchdog Alert Resolve Error]:', resErr);
        }
      }
    }
  } catch (cycleError) {
    console.error('[Watchdog Cycle Error]:', cycleError);
  }
}

/**
 * Starts the watchdog background loop.
 */
function start() {
  if (intervalId) return;

  serverStartedAt = Date.now();
  console.log(`[Watchdog Startup] Initializing driver watchdog (Interval: ${monitoringConfig.WATCHDOG_INTERVAL_SECONDS}s, Startup Grace: ${monitoringConfig.STARTUP_GRACE_SECONDS}s)`);

  // Rebuild state from DB
  rebuildStateFromDatabase();

  intervalId = setInterval(() => {
    runEvaluationCycle();
  }, monitoringConfig.WATCHDOG_INTERVAL_SECONDS * 1000);
}

/**
 * Stops the watchdog loop.
 */
function stop() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[Watchdog] Stopped driver watchdog interval.');
  }
}

/**
 * Admin demo fault simulation: lets admins force a bus into fault states for live demo.
 *
 * @param {Object} params
 * @param {string} params.busId
 * @param {string} params.faultType - 'trip_not_started' | 'signal_lost' | 'gps_off_early' | 'permission_denied' | 'recover'
 */
async function simulateDemoFault({ busId, faultType }) {
  const bus = await Bus.findById(busId);
  if (!bus) {
    throw new Error('Bus not found for demo fault simulation');
  }

  const busIdStr = bus._id.toString();

  switch (faultType) {
    case 'trip_not_started': {
      // Force bus into simulated real-driver session but with trip not started
      heartbeatService.recordDriverStatus(bus, 'ok');
      const state = heartbeatService.getBusHeartbeat(busIdStr);
      if (state) {
        state.isRealDriver = true;
        state.tripState = 'not_started';
        state.tripStartTime = null;
        state.lastPingTime = null;
      }
      break;
    }
    case 'signal_lost': {
      // Force bus into active trip with last ping > 75 seconds ago (exceeding 60s threshold)
      heartbeatService.recordDriverPing(
        bus,
        {
          latitude: bus.currentLocation?.latitude || 12.3086,
          longitude: bus.currentLocation?.longitude || 76.6531,
          speed: 25,
          heading: 90,
          accuracy: 10,
          deviceTimestamp: new Date(Date.now() - 75000)
        },
        'ok'
      );
      const state = heartbeatService.getBusHeartbeat(busIdStr);
      if (state) {
        state.isRealDriver = true;
        state.tripState = 'active';
        state.lastPingTime = new Date(Date.now() - 75000);
      }
      break;
    }
    case 'gps_off_early': {
      // Force bus into ended trip state during an active shift
      heartbeatService.recordDriverStatus(bus, 'ok');
      const state = heartbeatService.getBusHeartbeat(busIdStr);
      if (state) {
        state.isRealDriver = true;
        state.tripState = 'ended';
        state.tripEndedAt = new Date();
      }
      break;
    }
    case 'permission_denied': {
      // Force driver device to report permission denied
      heartbeatService.recordDriverStatus(bus, 'permission_denied');
      break;
    }
    case 'recover': {
      // Restore normal pinging and trip activity
      heartbeatService.recordDriverPing(
        bus,
        {
          latitude: bus.currentLocation?.latitude || 12.3086,
          longitude: bus.currentLocation?.longitude || 76.6531,
          speed: 26,
          heading: 180,
          accuracy: 8,
          deviceTimestamp: new Date()
        },
        'ok'
      );
      const state = heartbeatService.getBusHeartbeat(busIdStr);
      if (state) {
        state.isRealDriver = true;
        state.tripState = 'active';
        state.clientStatus = 'ok';
        state.tripStartTime = new Date(Date.now() - 60000);
        state.lastPingTime = new Date();
      }
      break;
    }
    default:
      throw new Error(`Unknown fault type: ${faultType}`);
  }

  // Force an evaluation cycle immediately so the demo reflects instantly
  await runEvaluationCycle();

  return {
    success: true,
    busId: bus._id,
    busNumber: bus.busNumber,
    faultType,
    currentState: heartbeatService.getBusHeartbeat(busIdStr)
  };
}

module.exports = {
  start,
  stop,
  runEvaluationCycle,
  simulateDemoFault
};
