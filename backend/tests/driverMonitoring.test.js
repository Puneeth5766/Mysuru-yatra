const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');

const {
  parseTimeToMinutes,
  normalizeDaysOfWeek,
  validateShiftInput,
  checkShiftOverlap
} = require('../utils/shiftValidator');

const heartbeatService = require('../services/heartbeatService');
const alertService = require('../services/alertService');
const socketService = require('../services/socketService');
const monitoringConfig = require('../config/monitoringConfig');

describe('Driver Monitoring: Shift Validation & Overlap Algorithms', () => {
  it('1. parseTimeToMinutes correctly converts 24h HH:mm to minutes', () => {
    assert.strictEqual(parseTimeToMinutes('00:00'), 0);
    assert.strictEqual(parseTimeToMinutes('06:30'), 390);
    assert.strictEqual(parseTimeToMinutes('14:00'), 840);
    assert.strictEqual(parseTimeToMinutes('23:59'), 1439);
    assert.strictEqual(parseTimeToMinutes('24:00'), null); // invalid hour
    assert.strictEqual(parseTimeToMinutes('12:60'), null); // invalid minute
    assert.strictEqual(parseTimeToMinutes('invalid'), null);
  });

  it('2. normalizeDaysOfWeek handles integers, strings, and eliminates duplicates', () => {
    const res1 = normalizeDaysOfWeek([1, 2, 3, 2, 1]);
    assert.deepStrictEqual(res1, [1, 2, 3]);

    const res2 = normalizeDaysOfWeek(['monday', 'WEDNESDAY', 'Fri', 'sun']);
    assert.deepStrictEqual(res2, [0, 1, 3, 5]);

    const invalid = normalizeDaysOfWeek(['funday']);
    assert.strictEqual(invalid, null);

    const empty = normalizeDaysOfWeek([]);
    assert.strictEqual(empty, null);
  });

  it('3. validateShiftInput accepts valid shift definitions', () => {
    const valid = validateShiftInput({
      bus: '507f1f77bcf86cd799439011',
      startTime: '06:00',
      endTime: '14:00',
      daysOfWeek: [1, 2, 3, 4, 5]
    });

    assert.strictEqual(valid.isValid, true);
    assert.strictEqual(valid.errors.length, 0);
    assert.strictEqual(valid.sanitized.startTime, '06:00');
    assert.strictEqual(valid.sanitized.endTime, '14:00');
    assert.deepStrictEqual(valid.sanitized.daysOfWeek, [1, 2, 3, 4, 5]);
  });

  it('4. validateShiftInput rejects end time before or equal to start time', () => {
    const inverted = validateShiftInput({
      bus: '507f1f77bcf86cd799439011',
      startTime: '14:00',
      endTime: '08:00',
      daysOfWeek: [1, 2, 3]
    });
    assert.strictEqual(inverted.isValid, false);
    assert.ok(inverted.errors.some(e => e.includes('strictly after start time')));

    const equal = validateShiftInput({
      bus: '507f1f77bcf86cd799439011',
      startTime: '09:00',
      endTime: '09:00',
      daysOfWeek: [1, 2, 3]
    });
    assert.strictEqual(equal.isValid, false);
  });

  it('5. validateShiftInput rejects missing bus or invalid times', () => {
    const noBus = validateShiftInput({
      startTime: '06:00',
      endTime: '14:00',
      daysOfWeek: [1]
    });
    assert.strictEqual(noBus.isValid, false);
    assert.ok(noBus.errors.some(e => e.includes('Bus ID is required')));

    const badTime = validateShiftInput({
      bus: '507f1f77bcf86cd799439011',
      startTime: '6am',
      endTime: '2pm',
      daysOfWeek: [1]
    });
    assert.strictEqual(badTime.isValid, false);
  });

  it('6. checkShiftOverlap detects non-overlapping shifts on the same day (boundary touching is permitted)', () => {
    const existing = [
      {
        id: 'shift-1',
        startTime: '06:00',
        endTime: '14:00',
        daysOfWeek: [1, 2, 3, 4, 5],
        active: true
      }
    ];

    // Shift 2 starts exactly when Shift 1 ends (14:00)
    const candidate1 = {
      startTime: '14:00',
      endTime: '22:00',
      daysOfWeek: [1, 2, 3, 4, 5],
      active: true
    };
    const res1 = checkShiftOverlap(candidate1, existing);
    assert.strictEqual(res1.hasOverlap, false);

    // Shift 3 runs before Shift 1 starts (00:00 to 06:00)
    const candidate2 = {
      startTime: '00:00',
      endTime: '06:00',
      daysOfWeek: [1, 2, 3, 4, 5],
      active: true
    };
    const res2 = checkShiftOverlap(candidate2, existing);
    assert.strictEqual(res2.hasOverlap, false);
  });

  it('7. checkShiftOverlap detects overlapping shifts sharing days of the week', () => {
    const existing = [
      {
        id: 'shift-morning',
        startTime: '06:00',
        endTime: '14:00',
        daysOfWeek: [1, 2, 3, 4, 5],
        active: true
      }
    ];

    // Overlaps by 2 hours (12:00 to 14:00)
    const candidate = {
      startTime: '12:00',
      endTime: '20:00',
      daysOfWeek: [5, 6, 0], // Friday overlaps with existing
      active: true
    };

    const res = checkShiftOverlap(candidate, existing);
    assert.strictEqual(res.hasOverlap, true);
    assert.strictEqual(res.conflictingShift.id, 'shift-morning');
    assert.deepStrictEqual(res.sharedDays, [5]); // Friday
  });

  it('8. checkShiftOverlap permits identical hours on completely different days', () => {
    const existing = [
      {
        id: 'shift-weekday',
        startTime: '08:00',
        endTime: '16:00',
        daysOfWeek: [1, 2, 3, 4, 5], // Mon-Fri
        active: true
      }
    ];

    const candidate = {
      startTime: '08:00',
      endTime: '16:00',
      daysOfWeek: [0, 6], // Sat-Sun
      active: true
    };

    const res = checkShiftOverlap(candidate, existing);
    assert.strictEqual(res.hasOverlap, false);
  });

  it('9. checkShiftOverlap ignores inactive shifts and self on update', () => {
    const existing = [
      {
        id: 'shift-self',
        startTime: '08:00',
        endTime: '16:00',
        daysOfWeek: [1, 2, 3],
        active: true
      },
      {
        id: 'shift-inactive',
        startTime: '10:00',
        endTime: '18:00',
        daysOfWeek: [1, 2, 3],
        active: false // Inactive should not trigger collision
      }
    ];

    // Candidate is the same as shift-self (updating itself)
    const resSelf = checkShiftOverlap(
      { startTime: '08:00', endTime: '16:00', daysOfWeek: [1, 2, 3], active: true },
      existing,
      'shift-self'
    );
    assert.strictEqual(resSelf.hasOverlap, false);
  });
});

describe('Driver Monitoring: Heartbeat & Last-Seen In-Memory Tracking', () => {
  beforeEach(() => {
    heartbeatService.clear();
  });

  it('1. recordDriverPing stores last known position, ping time, and sets isRealDriver=true', () => {
    const mockBus = { _id: 'bus-101', busNumber: 'KA-09-F-1001' };
    const ping = {
      latitude: 12.3086,
      longitude: 76.6531,
      speed: 24.5,
      heading: 180,
      accuracy: 12,
      deviceTimestamp: new Date('2026-11-11T10:00:00Z')
    };

    const state = heartbeatService.recordDriverPing(mockBus, ping, 'ok');
    assert.strictEqual(state.busId, 'bus-101');
    assert.strictEqual(state.busNumber, 'KA-09-F-1001');
    assert.strictEqual(state.clientStatus, 'ok');
    assert.strictEqual(state.tripState, 'active');
    assert.strictEqual(state.isRealDriver, true);
    assert.strictEqual(state.lastKnownPosition.latitude, 12.3086);
    assert.strictEqual(state.lastKnownPosition.speed, 24.5);
  });

  it('2. recordDriverStatus normalizes client status (permission_denied, position_unavailable, timeout)', () => {
    const mockBus = { _id: 'bus-102', busNumber: 'KA-09-F-1002' };

    const state1 = heartbeatService.recordDriverStatus(mockBus, 'permission denied');
    assert.strictEqual(state1.clientStatus, 'permission_denied');

    const state2 = heartbeatService.recordDriverStatus(mockBus, 'position_unavailable');
    assert.strictEqual(state2.clientStatus, 'position_unavailable');

    const state3 = heartbeatService.recordDriverStatus(mockBus, 'timeout');
    assert.strictEqual(state3.clientStatus, 'timeout');
  });

  it('3. Trip lifecycle tracking (start and end)', () => {
    const mockBus = { _id: 'bus-103', busNumber: 'KA-09-F-1003' };
    const mockTrip = { _id: 'trip-999' };

    const startState = heartbeatService.recordTripStart(mockBus, mockTrip);
    assert.strictEqual(startState.tripState, 'active');
    assert.strictEqual(startState.activeTripId, 'trip-999');

    const endState = heartbeatService.recordTripEnd(mockBus, mockTrip);
    assert.strictEqual(endState.tripState, 'ended');
    assert.strictEqual(endState.activeTripId, null);
  });

  it('4. Real driver sessions are strictly distinguished from simulated/replay buses', () => {
    const mockBus = { _id: 'bus-real', busNumber: 'KA-09-F-REAL' };
    heartbeatService.recordDriverPing(mockBus, { latitude: 12.3, longitude: 76.6 }, 'ok');

    const realList = heartbeatService.getAllRealDriverHeartbeats();
    assert.strictEqual(realList.length, 1);
    assert.strictEqual(realList[0].busId, 'bus-real');

    // Query non-existent bus returns null (simulator bus has no real driver heartbeat)
    assert.strictEqual(heartbeatService.getBusHeartbeat('bus-simulated'), null);
  });
});

describe('Driver Monitoring: Alert Model, De-Duplication & Lifecycle (Mocked Storage)', () => {
  // In-memory mock store to verify alertService logic without running MongoDB daemon
  let inMemoryAlerts = [];
  let alertIdCounter = 1;

  // Save original model methods
  const AlertModel = require('../models/Alert');
  let origFindOne, origFindById, origSave, origFind, origCountDocuments;

  beforeEach(() => {
    inMemoryAlerts = [];
    alertIdCounter = 1;

    // Mock Alert.findOne
    origFindOne = AlertModel.findOne;
    AlertModel.findOne = function(query) {
      const match = inMemoryAlerts.find(item => {
        if (query.dedupKey && item.dedupKey !== query.dedupKey) return false;
        if (query.status && query.status.$in) {
          if (!query.status.$in.includes(item.status)) return false;
        } else if (query.status && item.status !== query.status) {
          return false;
        }
        return true;
      });

      const chain = {
        populate: () => chain,
        then: (resolve) => resolve(match || null)
      };
      return chain;
    };

    // Mock Alert.findById
    origFindById = AlertModel.findById;
    AlertModel.findById = function(id) {
      const item = inMemoryAlerts.find(a => String(a._id) === String(id));
      const chain = {
        populate: () => chain,
        then: (resolve) => resolve(item || null)
      };
      return chain;
    };

    // Mock instance save
    AlertModel.prototype.save = async function() {
      if (!this._id) {
        this._id = `mock-alert-${alertIdCounter++}`;
        this.createdAt = new Date();
      }
      this.updatedAt = new Date();

      const existingIndex = inMemoryAlerts.findIndex(a => String(a._id) === String(this._id));
      if (existingIndex >= 0) {
        inMemoryAlerts[existingIndex] = this;
      } else {
        inMemoryAlerts.push(this);
      }
      return this;
    };

    // Mock countDocuments & find
    origCountDocuments = AlertModel.countDocuments;
    AlertModel.countDocuments = async function() {
      return inMemoryAlerts.length;
    };

    origFind = AlertModel.find;
    AlertModel.find = function() {
      const chain = {
        populate: () => chain,
        sort: () => chain,
        skip: () => chain,
        limit: () => inMemoryAlerts
      };
      return chain;
    };
  });

  it('1. raise creates a new alert with status=open and correct metadata', async () => {
    const res = await alertService.raise({
      type: alertService.ALERT_TYPES.TRIP_NOT_STARTED,
      bus: '507f1f77bcf86cd799439011',
      message: 'Bus KA-09-F-1001 did not start shift on time',
      severity: 'warning',
      dedupKey: 'TRIP_NOT_STARTED:507f1f77bcf86cd799439011:2026-11-11:shift-1'
    });

    assert.strictEqual(res.isNew, true);
    assert.strictEqual(res.alert.type, 'TRIP_NOT_STARTED');
    assert.strictEqual(res.alert.status, 'open');
    assert.strictEqual(res.alert.severity, 'warning');
    assert.strictEqual(inMemoryAlerts.length, 1);
  });

  it('2. raise is idempotent: calling raise with the same open dedupKey does NOT duplicate', async () => {
    const dedupKey = 'SIGNAL_LOST:bus-101:trip-1';

    const first = await alertService.raise({
      type: alertService.ALERT_TYPES.SIGNAL_LOST,
      bus: 'bus-101',
      message: 'Signal lost for 60 seconds',
      severity: 'warning',
      dedupKey
    });
    assert.strictEqual(first.isNew, true);
    assert.strictEqual(inMemoryAlerts.length, 1);

    // Call raise again with identical dedupKey
    const second = await alertService.raise({
      type: alertService.ALERT_TYPES.SIGNAL_LOST,
      bus: 'bus-101',
      message: 'Signal lost for 60 seconds (retry)',
      severity: 'warning',
      dedupKey
    });

    assert.strictEqual(second.isNew, false);
    assert.strictEqual(second.alert._id, first.alert._id);
    assert.strictEqual(inMemoryAlerts.length, 1); // No new document added!
  });

  it('3. acknowledge transitions open alert to acknowledged and sets acknowledgedBy', async () => {
    const { alert } = await alertService.raise({
      type: alertService.ALERT_TYPES.GPS_OFF_EARLY,
      bus: 'bus-101',
      message: 'GPS stopped before shift ended',
      dedupKey: 'GPS_OFF_EARLY:bus-101'
    });

    const acked = await alertService.acknowledge(alert._id, 'admin@mysuruyatra.gov.in');
    assert.strictEqual(acked.status, 'acknowledged');
    assert.strictEqual(acked.acknowledgedBy, 'admin@mysuruyatra.gov.in');
    assert.ok(acked.acknowledgedAt instanceof Date);
  });

  it('4. resolve transitions alert to resolved with manual or auto reason', async () => {
    const { alert } = await alertService.raise({
      type: alertService.ALERT_TYPES.PERMISSION_DENIED,
      bus: 'bus-101',
      message: 'Driver denied GPS permission',
      dedupKey: 'PERMISSION_DENIED:bus-101'
    });

    const resolved = await alertService.resolve(alert._id, {
      resolvedReason: 'auto',
      adminIdentifier: 'system-watchdog'
    });

    assert.strictEqual(resolved.status, 'resolved');
    assert.strictEqual(resolved.resolvedReason, 'auto');
    assert.ok(resolved.resolvedAt instanceof Date);
  });

  it('5. Cannot acknowledge an alert that is already resolved', async () => {
    const { alert } = await alertService.raise({
      type: alertService.ALERT_TYPES.SIGNAL_LOST,
      bus: 'bus-101',
      message: 'Signal lost',
      dedupKey: 'SIGNAL_LOST:test'
    });

    await alertService.resolve(alert._id, { resolvedReason: 'manual' });

    await assert.rejects(
      async () => {
        await alertService.acknowledge(alert._id, 'admin');
      },
      /Cannot acknowledge an alert that is already resolved/
    );
  });

  it('6. Configuration thresholds have expected defaults and types', () => {
    assert.strictEqual(typeof monitoringConfig.LATE_START_GRACE_MINUTES, 'number');
    assert.strictEqual(typeof monitoringConfig.SIGNAL_LOST_SECONDS, 'number');
    assert.strictEqual(typeof monitoringConfig.EARLY_END_GRACE_MINUTES, 'number');
    assert.strictEqual(typeof monitoringConfig.WATCHDOG_INTERVAL_SECONDS, 'number');
    assert.strictEqual(monitoringConfig.TIMEZONE, 'Asia/Kolkata');

    assert.strictEqual(monitoringConfig.LATE_START_GRACE_MINUTES, 10);
    assert.strictEqual(monitoringConfig.SIGNAL_LOST_SECONDS, 60);
    assert.strictEqual(monitoringConfig.EARLY_END_GRACE_MINUTES, 10);
    assert.strictEqual(monitoringConfig.WATCHDOG_INTERVAL_SECONDS, 15);
  });
});


const {
  getKolkataTimeComponents,
  getShiftInstanceWindow,
  evaluateWatchdogDecision
} = require('../utils/watchdogDecision');

describe('Driver Monitoring: Watchdog Decision Logic & Boundary Tests', () => {
  const dummyShift = {
    _id: 'shift-morning-1',
    bus: 'bus-1',
    route: 'route-1',
    startTime: '06:00',
    endTime: '14:00',
    daysOfWeek: [1, 2, 3, 4, 5], // Mon-Fri
    active: true
  };

  const dummyMidnightShift = {
    _id: 'shift-night-1',
    bus: 'bus-night',
    route: 'route-1',
    startTime: '22:00',
    endTime: '06:00',
    daysOfWeek: [3], // Wednesday night
    active: true
  };

  const mockConfig = {
    LATE_START_GRACE_MINUTES: 10,
    SIGNAL_LOST_SECONDS: 60,
    EARLY_END_GRACE_MINUTES: 10,
    STARTUP_GRACE_SECONDS: 45
  };

  it('1. getKolkataTimeComponents returns exact IST hours, minutes, and weekday', () => {
    // 2026-11-11 04:30:00 UTC = 2026-11-11 10:00:00 IST (Wednesday = day 3)
    const fixedUtc = new Date('2026-11-11T04:30:00.000Z');
    const comp = getKolkataTimeComponents(fixedUtc);

    assert.strictEqual(comp.year, 2026);
    assert.strictEqual(comp.month, 11);
    assert.strictEqual(comp.day, 11);
    assert.strictEqual(comp.dayOfWeek, 3); // Wednesday
    assert.strictEqual(comp.hours, 10);
    assert.strictEqual(comp.minutes, 0);
    assert.strictEqual(comp.currentMinutes, 600);
  });

  it('2. getShiftInstanceWindow identifies active daytime shift and exact boundaries', () => {
    // Wednesday 08:30 IST (03:00 UTC) -> should be active for 06:00-14:00 shift
    const nowActive = new Date('2026-11-11T03:00:00.000Z');
    const windowActive = getShiftInstanceWindow(nowActive, dummyShift);

    assert.strictEqual(windowActive.isActive, true);
    assert.ok(windowActive.shiftStart instanceof Date);
    assert.ok(windowActive.shiftEnd instanceof Date);
    assert.strictEqual(windowActive.shiftStart.toISOString(), '2026-11-11T00:30:00.000Z'); // 06:00 IST
    assert.strictEqual(windowActive.shiftEnd.toISOString(), '2026-11-11T08:30:00.000Z');   // 14:00 IST

    // Wednesday 15:00 IST (09:30 UTC) -> should be inactive
    const nowInactive = new Date('2026-11-11T09:30:00.000Z');
    const windowInactive = getShiftInstanceWindow(nowInactive, dummyShift);
    assert.strictEqual(windowInactive.isActive, false);
  });

  it('3. getShiftInstanceWindow accurately handles midnight-crossing shifts across two days', () => {
    // Wednesday 23:00 IST (17:30 UTC) -> Active evening portion of 22:00-06:00 shift
    const eveningUtc = new Date('2026-11-11T17:30:00.000Z');
    const winEvening = getShiftInstanceWindow(eveningUtc, dummyMidnightShift);
    assert.strictEqual(winEvening.isActive, true);
    assert.strictEqual(winEvening.shiftStart.toISOString(), '2026-11-11T16:30:00.000Z'); // 22:00 IST Wed
    assert.strictEqual(winEvening.shiftEnd.toISOString(), '2026-11-12T00:30:00.000Z');   // 06:00 IST Thu

    // Thursday 02:30 IST (21:00 UTC Wed) -> Active early morning portion of Wednesday's shift
    const morningUtc = new Date('2026-11-11T21:00:00.000Z');
    const winMorning = getShiftInstanceWindow(morningUtc, dummyMidnightShift);
    assert.strictEqual(winMorning.isActive, true);
    assert.strictEqual(winMorning.shiftStart.toISOString(), '2026-11-11T16:30:00.000Z');
    assert.strictEqual(winMorning.shiftEnd.toISOString(), '2026-11-12T00:30:00.000Z');

    // Thursday 12:00 IST (06:30 UTC Thu) -> Inactive
    const noonUtc = new Date('2026-11-12T06:30:00.000Z');
    const winNoon = getShiftInstanceWindow(noonUtc, dummyMidnightShift);
    assert.strictEqual(winNoon.isActive, false);
  });

  it('4. Simulator and non-real-driver buses are strictly excluded from all alerts', () => {
    const now = new Date('2026-11-11T03:00:00.000Z'); // 08:30 IST
    const simBusState = {
      busId: 'bus-sim',
      busNumber: 'SIM-001',
      isRealDriver: false, // Simulated
      tripState: 'not_started',
      clientStatus: 'permission_denied'
    };

    const decision = evaluateWatchdogDecision({
      now,
      shift: dummyShift,
      busState: simBusState,
      config: mockConfig
    });

    assert.strictEqual(decision.alertsToRaise.length, 0);
    assert.strictEqual(decision.alertsToResolve.length, 0);
  });

  it('5. PERMISSION_DENIED: raises immediately and auto-resolves when permission restored', () => {
    const now = new Date('2026-11-11T03:00:00.000Z'); // 08:30 IST
    const deniedBusState = {
      busId: 'bus-1',
      busNumber: 'KA-09-F-1001',
      isRealDriver: true,
      tripState: 'active',
      lastPingTime: now,
      clientStatus: 'permission_denied'
    };

    // 1. Raise test
    const raiseDecision = evaluateWatchdogDecision({
      now,
      shift: dummyShift,
      busState: deniedBusState,
      config: mockConfig,
      openAlerts: []
    });

    assert.strictEqual(raiseDecision.alertsToRaise.length, 1);
    assert.strictEqual(raiseDecision.alertsToRaise[0].type, 'PERMISSION_DENIED');
    assert.strictEqual(raiseDecision.alertsToRaise[0].severity, 'critical');

    // 2. Auto-resolve test when permission restored to ok
    const restoredBusState = {
      ...deniedBusState,
      clientStatus: 'ok'
    };
    const openAlerts = [{ _id: 'alert-perm-1', type: 'PERMISSION_DENIED', status: 'open' }];

    const resolveDecision = evaluateWatchdogDecision({
      now,
      shift: dummyShift,
      busState: restoredBusState,
      config: mockConfig,
      openAlerts
    });

    assert.strictEqual(resolveDecision.alertsToRaise.length, 0);
    assert.strictEqual(resolveDecision.alertsToResolve.length, 1);
    assert.strictEqual(resolveDecision.alertsToResolve[0].type, 'PERMISSION_DENIED');
    assert.strictEqual(resolveDecision.alertsToResolve[0].resolvedReason, 'auto');
  });

  it('6. TRIP_NOT_STARTED: respects late-start grace period and auto-resolves when trip starts', () => {
    // Shift is 06:00 to 14:00 IST (Shift start = 00:30 UTC)
    // Subtest A: At 06:05 IST (00:35 UTC), only 5 min into shift -> within 10 min grace -> NO alert
    const withinGrace = new Date('2026-11-11T00:35:00.000Z');
    const busStateUnstarted = {
      busId: 'bus-1',
      busNumber: 'KA-09-F-1001',
      isRealDriver: true,
      tripState: 'not_started',
      clientStatus: 'ok'
    };

    const decGrace = evaluateWatchdogDecision({
      now: withinGrace,
      shift: dummyShift,
      busState: busStateUnstarted,
      config: mockConfig,
      openAlerts: []
    });
    assert.strictEqual(decGrace.alertsToRaise.length, 0);

    // Subtest B: At 06:15 IST (00:45 UTC), 15 min into shift -> past 10 min grace -> RAISES alert
    const pastGrace = new Date('2026-11-11T00:45:00.000Z');
    const decLate = evaluateWatchdogDecision({
      now: pastGrace,
      shift: dummyShift,
      busState: busStateUnstarted,
      config: mockConfig,
      openAlerts: []
    });
    assert.strictEqual(decLate.alertsToRaise.length, 1);
    assert.strictEqual(decLate.alertsToRaise[0].type, 'TRIP_NOT_STARTED');

    // Subtest C: Auto-resolve when driver starts trip
    const busStateActive = {
      ...busStateUnstarted,
      tripState: 'active',
      tripStartTime: pastGrace,
      lastPingTime: pastGrace
    };
    const openAlerts = [{ _id: 'alert-tns-1', type: 'TRIP_NOT_STARTED', status: 'open' }];

    const decResolve = evaluateWatchdogDecision({
      now: pastGrace,
      shift: dummyShift,
      busState: busStateActive,
      config: mockConfig,
      openAlerts
    });
    assert.strictEqual(decResolve.alertsToRaise.length, 0);
    assert.strictEqual(decResolve.alertsToResolve.length, 1);
    assert.strictEqual(decResolve.alertsToResolve[0].type, 'TRIP_NOT_STARTED');
  });

  it('7. SIGNAL_LOST: detects silence exceeding threshold and auto-resolves when pings resume', () => {
    const now = new Date('2026-11-11T03:00:00.000Z'); // 08:30 IST

    // Subtest A: Ping was 40 seconds ago (<= 60s threshold) -> NO alert
    const busStateRecent = {
      busId: 'bus-1',
      busNumber: 'KA-09-F-1001',
      isRealDriver: true,
      tripState: 'active',
      lastPingTime: new Date(now.getTime() - 40000),
      clientStatus: 'ok'
    };
    const decRecent = evaluateWatchdogDecision({
      now,
      shift: dummyShift,
      busState: busStateRecent,
      config: mockConfig,
      openAlerts: []
    });
    assert.strictEqual(decRecent.alertsToRaise.length, 0);

    // Subtest B: Ping was 75 seconds ago (> 60s threshold) -> RAISES SIGNAL_LOST
    const busStateSilent = {
      ...busStateRecent,
      lastPingTime: new Date(now.getTime() - 75000)
    };
    const decSilent = evaluateWatchdogDecision({
      now,
      shift: dummyShift,
      busState: busStateSilent,
      config: mockConfig,
      openAlerts: []
    });
    assert.strictEqual(decSilent.alertsToRaise.length, 1);
    assert.strictEqual(decSilent.alertsToRaise[0].type, 'SIGNAL_LOST');

    // Subtest C: Pings resume (10s ago) with existing open alert -> AUTO-RESOLVES
    const busStateResumed = {
      ...busStateRecent,
      lastPingTime: new Date(now.getTime() - 10000)
    };
    const openAlerts = [{ _id: 'alert-sig-1', type: 'SIGNAL_LOST', status: 'open' }];
    const decResumed = evaluateWatchdogDecision({
      now,
      shift: dummyShift,
      busState: busStateResumed,
      config: mockConfig,
      openAlerts
    });
    assert.strictEqual(decResumed.alertsToRaise.length, 0);
    assert.strictEqual(decResumed.alertsToResolve.length, 1);
    assert.strictEqual(decResumed.alertsToResolve[0].type, 'SIGNAL_LOST');
  });

  it('8. GPS_OFF_EARLY: detects premature trip termination well before shift end', () => {
    // Shift ends at 14:00 IST (08:30 UTC).
    // At 13:00 IST (07:30 UTC), 1 hour before shift end (> 10m grace period)
    const earlyTime = new Date('2026-11-11T07:30:00.000Z');
    const busStateEndedEarly = {
      busId: 'bus-1',
      busNumber: 'KA-09-F-1001',
      isRealDriver: true,
      tripState: 'ended',
      tripEndedAt: earlyTime,
      clientStatus: 'ok'
    };

    const decEarly = evaluateWatchdogDecision({
      now: earlyTime,
      shift: dummyShift,
      busState: busStateEndedEarly,
      config: mockConfig,
      openAlerts: []
    });
    assert.strictEqual(decEarly.alertsToRaise.length, 1);
    assert.strictEqual(decEarly.alertsToRaise[0].type, 'GPS_OFF_EARLY');

    // If trip ends 5m before shift end (13:55 IST = 08:25 UTC, <= 10m grace period) -> NO alert
    const nearEndTime = new Date('2026-11-11T08:25:00.000Z');
    const busStateNormalEnd = {
      ...busStateEndedEarly,
      tripEndedAt: nearEndTime
    };
    const decNormal = evaluateWatchdogDecision({
      now: nearEndTime,
      shift: dummyShift,
      busState: busStateNormalEnd,
      config: mockConfig,
      openAlerts: []
    });
    assert.strictEqual(decNormal.alertsToRaise.length, 0);
  });

  it('9. Startup grace period suppresses alert storms on reboot', () => {
    // 08:30 IST during active shift, bus is silent and trip not started
    const now = new Date('2026-11-11T03:00:00.000Z');
    const busStateUnstarted = {
      busId: 'bus-1',
      busNumber: 'KA-09-F-1001',
      isRealDriver: true,
      tripState: 'not_started',
      clientStatus: 'ok'
    };

    // When isStartupGraceActive = true
    const decStartup = evaluateWatchdogDecision({
      now,
      shift: dummyShift,
      busState: busStateUnstarted,
      config: mockConfig,
      openAlerts: [],
      isStartupGraceActive: true
    });
    assert.strictEqual(decStartup.alertsToRaise.length, 0); // Suppressed!
  });

  it('10. De-duplication: open alerts are not re-emitted in alertsToRaise', () => {
    const now = new Date('2026-11-11T03:00:00.000Z');
    const busStateSilent = {
      busId: 'bus-1',
      busNumber: 'KA-09-F-1001',
      isRealDriver: true,
      tripState: 'active',
      lastPingTime: new Date(now.getTime() - 100000),
      clientStatus: 'ok'
    };

    const existingAlert = {
      _id: 'alert-open-1',
      type: 'SIGNAL_LOST',
      status: 'open'
    };

    const dec = evaluateWatchdogDecision({
      now,
      shift: dummyShift,
      busState: busStateSilent,
      config: mockConfig,
      openAlerts: [existingAlert]
    });

    assert.strictEqual(dec.alertsToRaise.length, 0); // No duplicate emitted
  });

  it('11. Auto-resolves shift alerts when shift ends normally', () => {
    // Current time is 15:00 IST (09:30 UTC), shift ended at 14:00 IST
    const afterShiftEnd = new Date('2026-11-11T09:30:00.000Z');
    const lingeringAlert = {
      _id: 'alert-lingering',
      shift: dummyShift._id,
      type: 'TRIP_NOT_STARTED',
      status: 'open'
    };

    const dec = evaluateWatchdogDecision({
      now: afterShiftEnd,
      shift: dummyShift,
      busState: { busId: 'bus-1', isRealDriver: true },
      config: mockConfig,
      openAlerts: [lingeringAlert]
    });

    assert.strictEqual(dec.alertsToRaise.length, 0);
    assert.strictEqual(dec.alertsToResolve.length, 1);
    assert.strictEqual(dec.alertsToResolve[0].alertId, 'alert-lingering');
    assert.strictEqual(dec.alertsToResolve[0].resolvedReason, 'auto');
  });
});
