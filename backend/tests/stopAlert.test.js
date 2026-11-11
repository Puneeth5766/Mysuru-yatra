const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');

const {
  ensureVerticesChainage,
  projectBusAlongRoute,
  calculateRemainingDistanceToStop,
  evaluateStopProximity
} = require('../utils/distanceAlongRoute');
const stopAlertService = require('../services/stopAlertService');

// Fixture 1: Simple straight polyline (South-to-North along Mysore corridor, ~1 km)
// ~111 meters per 0.001 deg latitude
const STRAIGHT_ROUTE_VERTICES = [
  { latitude: 12.3000, longitude: 76.6500, chainageMeters: 0 },
  { latitude: 12.3045, longitude: 76.6500, chainageMeters: 500 },
  { latitude: 12.3090, longitude: 76.6500, chainageMeters: 1000 }
];

// Fixture 2: L-shaped curved polyline (East then North)
const CURVED_ROUTE_VERTICES = [
  { latitude: 12.3000, longitude: 76.6500, chainageMeters: 0 },
  { latitude: 12.3000, longitude: 76.6545, chainageMeters: 500 }, // turn point
  { latitude: 12.3045, longitude: 76.6545, chainageMeters: 1000 }
];

// Target Stop: at chainage 500 meters
const TARGET_STOP = {
  id: 'stop_500m',
  name: 'Mysore Zoo Gate',
  chainage: 500
};

describe('Distance-Along-Route Engine', () => {

  describe('projectBusAlongRoute', () => {
    it('accurately projects point on straight route and returns along-route chainage', () => {
      // Halfway between vertex 0 and vertex 1 (~250m)
      const bus = { latitude: 12.30225, longitude: 76.6500 };
      const res = projectBusAlongRoute(bus, STRAIGHT_ROUTE_VERTICES);

      assert.strictEqual(res.isOffRoute, false);
      assert.ok(Math.abs(res.alongRouteDistanceMeters - 250) < 15, `Expected ~250m, got ${res.alongRouteDistanceMeters}`);
      assert.ok(res.crossTrackDistanceMeters < 5, `Expected cross-track < 5m, got ${res.crossTrackDistanceMeters}`);
    });

    it('snaps noisy GPS points within 100m tolerance to the route', () => {
      // 30 meters east of the route line
      // 0.00027 deg longitude at 12.3 deg lat is approx 30 meters
      const noisyBus = { latitude: 12.30225, longitude: 76.65027 };
      const res = projectBusAlongRoute(noisyBus, STRAIGHT_ROUTE_VERTICES, { offRouteToleranceMeters: 100 });

      assert.strictEqual(res.isOffRoute, false);
      assert.ok(res.crossTrackDistanceMeters > 20 && res.crossTrackDistanceMeters < 40);
      assert.ok(Math.abs(res.alongRouteDistanceMeters - 250) < 15);
    });

    it('flags bus as off-route when cross-track distance exceeds tolerance', () => {
      // 300 meters away from route line
      const offRouteBus = { latitude: 12.30225, longitude: 76.6530 };
      const res = projectBusAlongRoute(offRouteBus, STRAIGHT_ROUTE_VERTICES, { offRouteToleranceMeters: 100 });

      assert.strictEqual(res.isOffRoute, true);
      assert.strictEqual(res.alongRouteDistanceMeters, null);
      assert.ok(res.crossTrackDistanceMeters > 200);
    });

    it('correctly tracks position along curved route through corners', () => {
      // Bus on the second leg of the L-turn, at ~750m along route
      const bus = { latitude: 12.30225, longitude: 76.6545 };
      const res = projectBusAlongRoute(bus, CURVED_ROUTE_VERTICES);

      assert.strictEqual(res.isOffRoute, false);
      assert.ok(Math.abs(res.alongRouteDistanceMeters - 750) < 20, `Expected ~750m, got ${res.alongRouteDistanceMeters}`);
    });

    it('automatically calculates chainage if route vertices lack precomputed chainageMeters', () => {
      const rawVertices = [
        { latitude: 12.3000, longitude: 76.6500 },
        { latitude: 12.3090, longitude: 76.6500 }
      ];
      const bus = { latitude: 12.3045, longitude: 76.6500 };
      const res = projectBusAlongRoute(bus, rawVertices);

      assert.strictEqual(res.isOffRoute, false);
      assert.ok(res.alongRouteDistanceMeters > 480 && res.alongRouteDistanceMeters < 520);
    });
  });

  describe('calculateRemainingDistanceToStop', () => {
    it('returns positive remaining distance before the stop', () => {
      const res = calculateRemainingDistanceToStop(350, 500);
      assert.strictEqual(res.remainingMeters, 150);
      assert.strictEqual(res.hasPassed, false);
      assert.strictEqual(res.isOffRoute, false);
    });

    it('marks stop as passed when bus chainage exceeds stop chainage plus tolerance', () => {
      const res = calculateRemainingDistanceToStop(535, 500, { passedToleranceMeters: 25 });
      assert.strictEqual(res.remainingMeters, 0);
      assert.strictEqual(res.hasPassed, true);
    });

    it('returns null and isOffRoute if bus chainage is null', () => {
      const res = calculateRemainingDistanceToStop(null, 500);
      assert.strictEqual(res.remainingMeters, null);
      assert.strictEqual(res.isOffRoute, true);
    });
  });

  describe('evaluateStopProximity', () => {
    it('transitions to approaching at ~400m from stop', () => {
      // Stop is at 500m. Bus at ~120m -> distance remaining ~380m (within 400m threshold)
      // Bus latitude: 12.3000 + (120/1000) * 0.009 = 12.30108
      const busLocation = { latitude: 12.30108, longitude: 76.6500 };

      const res = evaluateStopProximity({
        busLocation,
        routeVertices: STRAIGHT_ROUTE_VERTICES,
        stopChainage: 500,
        currentStage: 'idle',
        approachingThreshold: 400,
        leaveNowThreshold: 100
      });

      assert.strictEqual(res.shouldAlert, true);
      assert.strictEqual(res.alertType, 'approaching');
      assert.strictEqual(res.nextStage, 'approaching');
      assert.ok(res.remainingMeters > 100 && res.remainingMeters <= 400);
    });

    it('does not re-fire approaching if already in approaching stage (hysteresis)', () => {
      const busLocation = { latitude: 12.30150, longitude: 76.6500 }; // ~330m remaining

      const res = evaluateStopProximity({
        busLocation,
        routeVertices: STRAIGHT_ROUTE_VERTICES,
        stopChainage: 500,
        currentStage: 'approaching',
        approachingThreshold: 400,
        leaveNowThreshold: 100
      });

      assert.strictEqual(res.shouldAlert, false);
      assert.strictEqual(res.alertType, null);
      assert.strictEqual(res.nextStage, 'approaching');
    });

    it('transitions to leave_now when remaining distance drops to <= 100m', () => {
      // Stop is at 500m. Bus at ~420m -> distance remaining ~80m
      const busLocation = { latitude: 12.30378, longitude: 76.6500 };

      const res = evaluateStopProximity({
        busLocation,
        routeVertices: STRAIGHT_ROUTE_VERTICES,
        stopChainage: 500,
        currentStage: 'approaching',
        approachingThreshold: 400,
        leaveNowThreshold: 100
      });

      assert.strictEqual(res.shouldAlert, true);
      assert.strictEqual(res.alertType, 'leave_now');
      assert.strictEqual(res.nextStage, 'leave_now');
      assert.ok(res.remainingMeters <= 100 && res.remainingMeters > 0);
    });

    it('does not re-fire leave_now if already in leave_now stage', () => {
      const busLocation = { latitude: 12.30400, longitude: 76.6500 }; // ~50m remaining

      const res = evaluateStopProximity({
        busLocation,
        routeVertices: STRAIGHT_ROUTE_VERTICES,
        stopChainage: 500,
        currentStage: 'leave_now',
        approachingThreshold: 400,
        leaveNowThreshold: 100
      });

      assert.strictEqual(res.shouldAlert, false);
      assert.strictEqual(res.alertType, null);
      assert.strictEqual(res.nextStage, 'leave_now');
    });

    it('jump-over fallback: fires leave_now immediately when bus skips from >100m to past stop between pings', () => {
      // Previous ping was at 150m remaining (outside leave_now zone).
      // Next ping jumps directly to 550m (50m past the 500m stop!).
      const jumpedBusLocation = { latitude: 12.30495, longitude: 76.6500 }; // ~550m chainage

      const res = evaluateStopProximity({
        busLocation: jumpedBusLocation,
        routeVertices: STRAIGHT_ROUTE_VERTICES,
        stopChainage: 500,
        lastRemainingMeters: 150, // jumped from 150m to past stop
        currentStage: 'approaching',
        approachingThreshold: 400,
        leaveNowThreshold: 100
      });

      assert.strictEqual(res.shouldAlert, true);
      assert.strictEqual(res.alertType, 'leave_now');
      assert.strictEqual(res.isJumped, true);
      assert.strictEqual(res.hasPassed, true);
      assert.strictEqual(res.nextStage, 'passed');
    });

    it('never alerts for an already passed stop if bus starts watching after passing it', () => {
      const busLocation = { latitude: 12.30600, longitude: 76.6500 }; // ~660m chainage, stop was at 500m

      const res = evaluateStopProximity({
        busLocation,
        routeVertices: STRAIGHT_ROUTE_VERTICES,
        stopChainage: 500,
        lastRemainingMeters: null,
        currentStage: 'idle',
        approachingThreshold: 400,
        leaveNowThreshold: 100
      });

      assert.strictEqual(res.alertType, 'passed');
      assert.strictEqual(res.hasPassed, true);
      assert.strictEqual(res.isJumped, false);
      assert.strictEqual(res.nextStage, 'passed');
    });
  });
});

describe('StopAlertService (Subscription & Lifecycle)', () => {
  let mockIo;
  let emittedEvents;

  beforeEach(() => {
    stopAlertService.clearAll();
    emittedEvents = [];

    // Mock Socket.IO instance
    mockIo = {
      to: (socketId) => ({
        emit: (event, payload) => {
          emittedEvents.push({ socketId, event, payload });
        }
      })
    };
    stopAlertService.setIo(mockIo);
  });

  it('subscribes passenger client and stores in memory without login or database', async () => {
    const res = await stopAlertService.subscribe({
      socketId: 'sock_123',
      clientId: 'client_anon_abc',
      busId: 'bus_101',
      routeId: 'route_1',
      stopId: 'stop_500m',
      stopName: 'Mysore Zoo Gate',
      stopChainage: 500,
      routeVertices: STRAIGHT_ROUTE_VERTICES
    });

    assert.strictEqual(res.success, true);
    assert.strictEqual(stopAlertService.getSubscriptionCount(), 1);

    const welcomeEvent = emittedEvents.find(e => e.event === 'passenger:watch_started');
    assert.ok(welcomeEvent);
    assert.strictEqual(welcomeEvent.payload.stopName, 'Mysore Zoo Gate');
  });

  it('unsubscribes client properly when requested', async () => {
    await stopAlertService.subscribe({
      socketId: 'sock_123',
      clientId: 'client_anon_abc',
      busId: 'bus_101',
      routeId: 'route_1',
      stopId: 'stop_500m',
      stopChainage: 500,
      routeVertices: STRAIGHT_ROUTE_VERTICES
    });

    assert.strictEqual(stopAlertService.getSubscriptionCount(), 1);

    const unsubRes = stopAlertService.unsubscribe({
      socketId: 'sock_123',
      clientId: 'client_anon_abc',
      stopId: 'stop_500m'
    });

    assert.strictEqual(unsubRes.success, true);
    assert.strictEqual(stopAlertService.getSubscriptionCount(), 0);
  });

  it('fires approaching and leave_now alerts directly to subscribed socket on bus movement', async () => {
    await stopAlertService.subscribe({
      socketId: 'sock_user_1',
      clientId: 'client_user_1',
      busId: 'bus_101',
      routeId: 'route_1',
      stopId: 'stop_500m',
      stopName: 'Mysore Zoo Gate',
      stopChainage: 500,
      routeVertices: STRAIGHT_ROUTE_VERTICES
    });

    // Ping 1: Bus at 120m chainage -> 380m remaining (approaching zone)
    await stopAlertService.handleBusLocationUpdate({
      busId: 'bus_101',
      busNumber: 'KA-09-F-1001',
      routeId: 'route_1',
      latitude: 12.30108,
      longitude: 76.6500,
      speed: 25,
      source: 'live'
    });

    const approachingEvent = emittedEvents.find(e => e.event === 'passenger:stop_approaching');
    assert.ok(approachingEvent, 'Approaching event must be fired');
    assert.strictEqual(approachingEvent.socketId, 'sock_user_1');
    assert.ok(approachingEvent.payload.message.includes('Approaching Mysore Zoo Gate'));

    // Ping 2: Bus moves closer (300m remaining) -> must NOT fire approaching again
    emittedEvents.length = 0;
    await stopAlertService.handleBusLocationUpdate({
      busId: 'bus_101',
      busNumber: 'KA-09-F-1001',
      routeId: 'route_1',
      latitude: 12.30180,
      longitude: 76.6500,
      speed: 25,
      source: 'live'
    });

    const secondApproaching = emittedEvents.find(e => e.event === 'passenger:stop_approaching');
    assert.strictEqual(secondApproaching, undefined, 'Approaching must not re-fire (hysteresis)');

    // Ping 3: Bus reaches 420m chainage -> 80m remaining (<=100m leave_now zone)
    emittedEvents.length = 0;
    await stopAlertService.handleBusLocationUpdate({
      busId: 'bus_101',
      busNumber: 'KA-09-F-1001',
      routeId: 'route_1',
      latitude: 12.30378,
      longitude: 76.6500,
      speed: 25,
      source: 'live'
    });

    const leaveNowEvent = emittedEvents.find(e => e.event === 'passenger:stop_leave_now');
    assert.ok(leaveNowEvent, 'Leave now event must be fired');
    assert.strictEqual(leaveNowEvent.socketId, 'sock_user_1');
    assert.ok(leaveNowEvent.payload.message.includes('Leave now!'));
  });

  it('supports simulated and replay buses for demo validation', async () => {
    await stopAlertService.subscribe({
      socketId: 'sock_demo',
      clientId: 'client_demo',
      busId: 'bus_sim',
      routeId: 'route_1',
      stopId: 'stop_500m',
      stopName: 'Mysore Zoo Gate',
      stopChainage: 500,
      routeVertices: STRAIGHT_ROUTE_VERTICES
    });

    // Simulated bus ping at 430m chainage (70m remaining)
    await stopAlertService.handleBusLocationUpdate({
      busId: 'bus_sim',
      busNumber: 'DEMO-SIM-01',
      routeId: 'route_1',
      latitude: 12.30387,
      longitude: 76.6500,
      speed: 25,
      source: 'simulated'
    });

    const leaveNow = emittedEvents.find(e => e.event === 'passenger:stop_leave_now');
    assert.ok(leaveNow);
    assert.strictEqual(leaveNow.payload.busSource, 'simulated');
  });
});
