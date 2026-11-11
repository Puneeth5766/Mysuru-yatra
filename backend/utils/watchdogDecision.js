/**
 * Pure, deterministic watchdog decision module.
 * Evaluates bus shift states and returns alerts to raise or auto-resolve.
 * Zero database dependency — fully testable with fixed timestamps.
 */

const { parseTimeToMinutes } = require('./shiftValidator');

/**
 * Extracts Asia/Kolkata date and time components.
 */
function getKolkataTimeComponents(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) {
    throw new Error('Invalid date provided to getKolkataTimeComponents');
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short'
  });

  const parts = formatter.formatToParts(d);
  const map = {};
  for (const p of parts) map[p.type] = p.value;

  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dayOfWeek = weekdayMap[map.weekday] ?? 0;
  const hours = parseInt(map.hour, 10) % 24;
  const minutes = parseInt(map.minute, 10);
  const seconds = parseInt(map.second, 10);
  const currentMinutes = hours * 60 + minutes;
  const dateStr = `${map.year}-${map.month}-${map.day}`;

  return {
    year: parseInt(map.year, 10),
    month: parseInt(map.month, 10),
    day: parseInt(map.day, 10),
    dayOfWeek,
    hours,
    minutes,
    seconds,
    currentMinutes,
    dateStr
  };
}

/**
 * Creates a UTC Date corresponding to a specific IST calendar date + minutes from midnight.
 * IST is UTC+05:30 (+330 minutes).
 */
function createKolkataDate(year, month, day, minutesFromMidnight) {
  // Midnight in IST of year-month-day corresponds to (year, month - 1, day, 0, 0) minus 330 minutes in UTC
  const utcMidnightMs = Date.UTC(year, month - 1, day, 0, 0, 0) - (330 * 60 * 1000);
  return new Date(utcMidnightMs + minutesFromMidnight * 60 * 1000);
}

/**
 * Evaluates whether a shift is active at a specific time, and determines the
 * shift instance start/end timestamps. Supports standard and midnight-crossing shifts.
 */
function getShiftInstanceWindow(date, shift) {
  if (!shift || !shift.startTime || !shift.endTime || !Array.isArray(shift.daysOfWeek)) {
    return { isActive: false, shiftStart: null, shiftEnd: null, instanceKey: null };
  }

  const nowComp = getKolkataTimeComponents(date);
  const startMin = parseTimeToMinutes(shift.startTime);
  const endMin = parseTimeToMinutes(shift.endTime);

  if (startMin === null || endMin === null) {
    return { isActive: false, shiftStart: null, shiftEnd: null, instanceKey: null };
  }

  // Standard Daytime Shift (e.g. 06:00 to 14:00)
  if (startMin < endMin) {
    const isTodayScheduled = shift.daysOfWeek.includes(nowComp.dayOfWeek);
    const isInTimeRange = nowComp.currentMinutes >= startMin && nowComp.currentMinutes < endMin;

    if (isTodayScheduled && isInTimeRange) {
      const shiftStart = createKolkataDate(nowComp.year, nowComp.month, nowComp.day, startMin);
      const shiftEnd = createKolkataDate(nowComp.year, nowComp.month, nowComp.day, endMin);
      const instanceKey = `${nowComp.dateStr}:${shift.startTime}`;
      return { isActive: true, shiftStart, shiftEnd, instanceKey };
    }

    return { isActive: false, shiftStart: null, shiftEnd: null, instanceKey: null };
  }

  // Midnight-Crossing Shift (e.g. 22:00 to 06:00)
  if (startMin > endMin) {
    // Case A: Evening portion (e.g. 22:00 - 23:59) on scheduled day
    if (nowComp.currentMinutes >= startMin && shift.daysOfWeek.includes(nowComp.dayOfWeek)) {
      const shiftStart = createKolkataDate(nowComp.year, nowComp.month, nowComp.day, startMin);
      // Ends on next calendar day at endMin
      const tomorrowUtc = new Date(Date.UTC(nowComp.year, nowComp.month - 1, nowComp.day + 1, 0, 0, 0));
      const shiftEnd = createKolkataDate(
        tomorrowUtc.getUTCFullYear(),
        tomorrowUtc.getUTCMonth() + 1,
        tomorrowUtc.getUTCDate(),
        endMin
      );
      const instanceKey = `${nowComp.dateStr}:${shift.startTime}`;
      return { isActive: true, shiftStart, shiftEnd, instanceKey };
    }

    // Case B: Early morning portion (e.g. 00:00 - 05:59) on day following scheduled day
    const prevDayOfWeek = (nowComp.dayOfWeek + 6) % 7;
    if (nowComp.currentMinutes < endMin && shift.daysOfWeek.includes(prevDayOfWeek)) {
      const yesterdayUtc = new Date(Date.UTC(nowComp.year, nowComp.month - 1, nowComp.day - 1, 0, 0, 0));
      const shiftStart = createKolkataDate(
        yesterdayUtc.getUTCFullYear(),
        yesterdayUtc.getUTCMonth() + 1,
        yesterdayUtc.getUTCDate(),
        startMin
      );
      const shiftEnd = createKolkataDate(nowComp.year, nowComp.month, nowComp.day, endMin);
      const yComp = getKolkataTimeComponents(yesterdayUtc);
      const instanceKey = `${yComp.dateStr}:${shift.startTime}`;
      return { isActive: true, shiftStart, shiftEnd, instanceKey };
    }

    return { isActive: false, shiftStart: null, shiftEnd: null, instanceKey: null };
  }

  return { isActive: false, shiftStart: null, shiftEnd: null, instanceKey: null };
}

/**
 * Pure decision function: evaluates a bus and shift at a given time and determines
 * alerts to raise or auto-resolve.
 *
 * @param {Object} params
 * @param {Date} params.now - Current timestamp
 * @param {Object} params.shift - Shift document
 * @param {Object} params.busState - Heartbeat bus state { busId, busNumber, isRealDriver, tripState, lastPingTime, clientStatus, tripStartTime, tripEndedAt, activeTripId }
 * @param {Object} params.config - Thresholds { LATE_START_GRACE_MINUTES, SIGNAL_LOST_SECONDS, EARLY_END_GRACE_MINUTES }
 * @param {Array} [params.openAlerts=[]] - Currently open/acknowledged alerts for this bus
 * @param {boolean} [params.isStartupGraceActive=false] - Whether server is in startup grace
 * @returns {Object} { alertsToRaise: Array, alertsToResolve: Array }
 */
function evaluateWatchdogDecision({
  now,
  shift,
  busState,
  config,
  openAlerts = [],
  isStartupGraceActive = false
}) {
  const alertsToRaise = [];
  const alertsToResolve = [];

  // 1. Simulator, replay, and demo buses must NEVER trigger alerts
  if (!busState || !busState.isRealDriver) {
    return { alertsToRaise, alertsToResolve };
  }

  // 2. Check shift active window
  const shiftWindow = getShiftInstanceWindow(now, shift);

  // If shift is NOT currently active:
  if (!shiftWindow.isActive) {
    // Auto-resolve any open alerts previously raised for this shift since the shift has ended
    for (const alert of openAlerts) {
      const alertShiftId = alert.shift?._id ? String(alert.shift._id) : (alert.shift ? String(alert.shift) : null);
      const curShiftId = shift._id ? String(shift._id) : (shift.id ? String(shift.id) : null);

      if (alertShiftId === curShiftId && alert.status !== 'resolved') {
        alertsToResolve.push({
          alertId: alert._id || alert.id,
          type: alert.type,
          resolvedReason: 'auto',
          note: 'Shift ended normally'
        });
      }
    }
    return { alertsToRaise, alertsToResolve };
  }

  const { shiftStart, shiftEnd, instanceKey } = shiftWindow;
  const nowMs = now.getTime();

  // Thresholds
  const lateGraceMs = (config.LATE_START_GRACE_MINUTES || 10) * 60 * 1000;
  const signalLostSec = config.SIGNAL_LOST_SECONDS || 60;
  const earlyGraceMs = (config.EARLY_END_GRACE_MINUTES || 10) * 60 * 1000;

  const busId = busState.busId;
  const busNumber = busState.busNumber || 'Unknown';
  const shiftId = shift._id ? String(shift._id) : (shift.id ? String(shift.id) : null);
  const routeId = shift.route?._id || shift.route || null;

  // Helper to check if an open alert of this type exists
  const hasOpenAlert = (type) => openAlerts.some(a => a.type === type && a.status !== 'resolved');
  const getOpenAlert = (type) => openAlerts.find(a => a.type === type && a.status !== 'resolved');

  // --- Condition D: PERMISSION_DENIED ---
  const isPermissionDenied = busState.clientStatus === 'permission_denied' || busState.clientStatus === 'position_unavailable';
  if (isPermissionDenied) {
    if (!hasOpenAlert('PERMISSION_DENIED') && !isStartupGraceActive) {
      alertsToRaise.push({
        type: 'PERMISSION_DENIED',
        bus: busId,
        route: routeId,
        shift: shiftId,
        driverCodeRef: busState.driverCodeRef || busId,
        message: `Driver on Bus ${busNumber} reported geolocation permission denied or GPS unavailable.`,
        severity: 'critical',
        dedupKey: `PERMISSION_DENIED:${busId}:${instanceKey}`
      });
    }
  } else if (busState.clientStatus === 'ok') {
    const existing = getOpenAlert('PERMISSION_DENIED');
    if (existing) {
      alertsToResolve.push({
        alertId: existing._id || existing.id,
        type: 'PERMISSION_DENIED',
        resolvedReason: 'auto',
        note: 'Driver location permission restored'
      });
    }
  }

  // --- Condition A: TRIP_NOT_STARTED ---
  const shiftRunningMs = nowMs - shiftStart.getTime();
  const tripHasStartedInShift = (
    busState.tripState === 'active' ||
    (busState.tripStartTime && new Date(busState.tripStartTime).getTime() >= shiftStart.getTime()) ||
    (busState.tripEndedAt && new Date(busState.tripEndedAt).getTime() >= shiftStart.getTime())
  );

  if (!tripHasStartedInShift && shiftRunningMs > lateGraceMs) {
    if (!hasOpenAlert('TRIP_NOT_STARTED') && !isStartupGraceActive) {
      const lateMinutes = Math.floor(shiftRunningMs / 60000);
      alertsToRaise.push({
        type: 'TRIP_NOT_STARTED',
        bus: busId,
        route: routeId,
        shift: shiftId,
        driverCodeRef: busState.driverCodeRef || busId,
        message: `Bus ${busNumber} did not start scheduled shift (${shift.startTime}-${shift.endTime}). Currently ${lateMinutes} minutes late.`,
        severity: 'warning',
        dedupKey: `TRIP_NOT_STARTED:${busId}:${shiftId}:${instanceKey}`
      });
    }
  } else if (tripHasStartedInShift) {
    const existing = getOpenAlert('TRIP_NOT_STARTED');
    if (existing) {
      alertsToResolve.push({
        alertId: existing._id || existing.id,
        type: 'TRIP_NOT_STARTED',
        resolvedReason: 'auto',
        note: 'Driver started trip'
      });
    }
  }

  // --- Condition B: SIGNAL_LOST ---
  if (busState.tripState === 'active') {
    const lastPingMs = busState.lastPingTime ? new Date(busState.lastPingTime).getTime() : 0;
    const silenceSec = Math.floor((nowMs - lastPingMs) / 1000);

    if (silenceSec > signalLostSec) {
      if (!hasOpenAlert('SIGNAL_LOST') && !isStartupGraceActive) {
        alertsToRaise.push({
          type: 'SIGNAL_LOST',
          bus: busId,
          route: routeId,
          shift: shiftId,
          driverCodeRef: busState.driverCodeRef || busId,
          message: `GPS signal lost on Bus ${busNumber}. No pings received for ${silenceSec} seconds during active trip.`,
          severity: 'warning',
          dedupKey: `SIGNAL_LOST:${busId}:${busState.activeTripId || instanceKey}`
        });
      }
    } else {
      // Pings are active and within silence limit: auto-resolve SIGNAL_LOST
      const existing = getOpenAlert('SIGNAL_LOST');
      if (existing) {
        alertsToResolve.push({
          alertId: existing._id || existing.id,
          type: 'SIGNAL_LOST',
          resolvedReason: 'auto',
          note: 'GPS signal resumed'
        });
      }
    }
  }

  // --- Condition C: GPS_OFF_EARLY ---
  const msUntilShiftEnd = shiftEnd.getTime() - nowMs;
  const isBeforeShiftEndGrace = msUntilShiftEnd > earlyGraceMs;

  if (isBeforeShiftEndGrace) {
    const tripEndedPrematurely = busState.tripState === 'ended' && busState.tripEndedAt && new Date(busState.tripEndedAt).getTime() >= shiftStart.getTime();

    if (tripEndedPrematurely) {
      if (!hasOpenAlert('GPS_OFF_EARLY') && !isStartupGraceActive) {
        const earlyMinutes = Math.round(msUntilShiftEnd / 60000);
        alertsToRaise.push({
          type: 'GPS_OFF_EARLY',
          bus: busId,
          route: routeId,
          shift: shiftId,
          driverCodeRef: busState.driverCodeRef || busId,
          message: `Driver ended trip or stopped GPS on Bus ${busNumber} early (${earlyMinutes}m before shift end at ${shift.endTime}).`,
          severity: 'critical',
          dedupKey: `GPS_OFF_EARLY:${busId}:${shiftId}:${instanceKey}`
        });
      }
    } else if (busState.tripState === 'active') {
      // If trip resumed or is active, auto-resolve GPS_OFF_EARLY
      const existing = getOpenAlert('GPS_OFF_EARLY');
      if (existing) {
        alertsToResolve.push({
          alertId: existing._id || existing.id,
          type: 'GPS_OFF_EARLY',
          resolvedReason: 'auto',
          note: 'Trip resumed before shift end'
        });
      }
    }
  }

  return { alertsToRaise, alertsToResolve };
}

module.exports = {
  getKolkataTimeComponents,
  getShiftInstanceWindow,
  evaluateWatchdogDecision
};
