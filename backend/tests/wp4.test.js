const test = require('node:test');
const assert = require('node:assert');
const {
  calculateETA,
  calculateProfileETA,
  calculateAdaptiveETA,
  getRouteSegments,
  TYPICAL_STOP_HALT_SECONDS,
  DEFAULT_MOVING_SPEED_KMH
} = require('../utils/etaCalculator');

// Mock route with geometry and 250m profile bins (typical 28–31 km/h moving)
function createMockRoute() {
  return {
    _id: 'mock-route-1851',
    name: 'Route 1851 (Depot)',
    displayName: 'Route 1851 (name pending)',
    dataSource: 'real-depot',
    totalLengthMeters: 5000,
    geometry: {
      vertices: [
        { latitude: 12.2000, longitude: 76.6900, chainageMeters: 0 },
        { latitude: 12.2090, longitude: 76.6900, chainageMeters: 1000 },
        { latitude: 12.2180, longitude: 76.6900, chainageMeters: 2000 },
        { latitude: 12.2270, longitude: 76.6900, chainageMeters: 3000 },
        { latitude: 12.2360, longitude: 76.6900, chainageMeters: 4000 },
        { latitude: 12.2450, longitude: 76.6900, chainageMeters: 5000 }
      ]
    },
    profile: {
      version: 'v1.0.0',
      tripsUsed: ['trip-wp4-mock'],
      bins: [
        // 20 bins of 250m each with empirical moving speeds (28–31 km/h)
        { binIndex: 0, startChainageMeters: 0, endChainageMeters: 250, medianSpeedKmh: 28.5 },
        { binIndex: 1, startChainageMeters: 250, endChainageMeters: 500, medianSpeedKmh: 29.0 },
        { binIndex: 2, startChainageMeters: 500, endChainageMeters: 750, medianSpeedKmh: 30.5 },
        { binIndex: 3, startChainageMeters: 750, endChainageMeters: 1000, medianSpeedKmh: 31.0 },
        { binIndex: 4, startChainageMeters: 1000, endChainageMeters: 1250, medianSpeedKmh: 29.5 },
        { binIndex: 5, startChainageMeters: 1250, endChainageMeters: 1500, medianSpeedKmh: 30.0 },
        { binIndex: 6, startChainageMeters: 1500, endChainageMeters: 1750, medianSpeedKmh: 31.0 },
        { binIndex: 7, startChainageMeters: 1750, endChainageMeters: 2000, medianSpeedKmh: 28.0 },
        { binIndex: 8, startChainageMeters: 2000, endChainageMeters: 2250, medianSpeedKmh: 29.2 },
        { binIndex: 9, startChainageMeters: 2250, endChainageMeters: 2500, medianSpeedKmh: 30.8 },
        { binIndex: 10, startChainageMeters: 2500, endChainageMeters: 2750, medianSpeedKmh: 31.0 },
        { binIndex: 11, startChainageMeters: 2750, endChainageMeters: 3000, medianSpeedKmh: 28.9 },
        { binIndex: 12, startChainageMeters: 3000, endChainageMeters: 3250, medianSpeedKmh: 30.1 },
        { binIndex: 13, startChainageMeters: 3250, endChainageMeters: 3500, medianSpeedKmh: 29.8 },
        { binIndex: 14, startChainageMeters: 3500, endChainageMeters: 3750, medianSpeedKmh: 30.4 },
        { binIndex: 15, startChainageMeters: 3750, endChainageMeters: 4000, medianSpeedKmh: 31.0 },
        { binIndex: 16, startChainageMeters: 4000, endChainageMeters: 4250, medianSpeedKmh: 28.5 },
        { binIndex: 17, startChainageMeters: 4250, endChainageMeters: 4500, medianSpeedKmh: 29.5 },
        { binIndex: 18, startChainageMeters: 4500, endChainageMeters: 4750, medianSpeedKmh: 30.0 },
        { binIndex: 19, startChainageMeters: 4750, endChainageMeters: 5000, medianSpeedKmh: 31.0 }
      ],
      // In-route traffic halt (e.g. at traffic junction at 2400m, duration 90s)
      halts: [
        { chainageMeters: 2400, avgDurationSeconds: 90, sampleCount: 1 }
      ]
    }
  };
}

function createMockStops() {
  return [
    { _id: 'stop-1', name: 'Origin Terminal', chainage: 0, location: { latitude: 12.2000, longitude: 76.6900 }, type: 'terminus' },
    { _id: 'stop-2', name: 'Kuvempunagar Complex', chainage: 1500, location: { latitude: 12.2135, longitude: 76.6900 }, type: 'regular' },
    { _id: 'stop-3', name: 'Jayanagar Gate', chainage: 3200, location: { latitude: 12.2288, longitude: 76.6900 }, type: 'regular' },
    { _id: 'stop-4', name: 'City Bus Stand (CBS)', chainage: 5000, location: { latitude: 12.2450, longitude: 76.6900 }, type: 'terminus' }
  ];
}

test('WP4 Engine 1: Route segmentation uses real speed profile (typically 28–31 km/h moving)', () => {
  const route = createMockRoute();
  const stops = createMockStops();

  const segments = getRouteSegments(route, stops);
  assert.strictEqual(segments.length, 3, 'Must split into 3 inter-stop corridor segments');

  // Verify Segment 0: Stop 1 -> Stop 2 (0 to 1500m)
  const seg0 = segments[0];
  assert.strictEqual(seg0.fromName, 'Origin Terminal');
  assert.strictEqual(seg0.toName, 'Kuvempunagar Complex');
  assert.strictEqual(seg0.distanceMeters, 1500);
  assert.strictEqual(seg0.distanceKm, 1.5);
  // Empirical speed must be in typical 28-31 km/h range
  assert.ok(seg0.baselineSpeedKmh >= 28 && seg0.baselineSpeedKmh <= 31,
    `Segment baseline speed (${seg0.baselineSpeedKmh} km/h) must be in typical 28–31 km/h profile`);
  // Intermediate stop dwell must be 30 seconds
  assert.strictEqual(seg0.typicalHaltSeconds, 30, 'Intermediate stop must add typical 30s dwell time');

  // Verify Segment 1: Stop 2 -> Stop 3 (1500 to 3200m)
  const seg1 = segments[1];
  assert.strictEqual(seg1.distanceMeters, 1700);
  assert.ok(seg1.baselineSpeedKmh >= 28 && seg1.baselineSpeedKmh <= 31);
  assert.strictEqual(seg1.typicalHaltSeconds, 30);
  assert.strictEqual(seg1.inRouteHaltsCount, 1, 'Segment 1 must capture the 2400m traffic halt');
  assert.strictEqual(seg1.inRouteHaltsDurationSec, 90, 'Halt duration must match 90s');

  // Verify Segment 2: Stop 3 -> Terminus (3200 to 5000m)
  const seg2 = segments[2];
  assert.strictEqual(seg2.toName, 'City Bus Stand (CBS)');
  assert.strictEqual(seg2.typicalHaltSeconds, 0, 'Terminus arrival does not add intermediate dwell');
});

test('WP4 Engine 2: Add typical halt time at stops (delays come from halts, not slow driving)', () => {
  const route = createMockRoute();
  const stops = createMockStops();

  // Bus is at chainage 500m (between Stop 1 and Stop 2)
  // Approaching Stop 4 (Terminus at 5000m).
  // Intermediate stops ahead: Stop 2 (1500m) and Stop 3 (3200m) -> 2 stops.
  // Each intermediate stop adds 30s dwell -> 60s total stop dwell.
  // Plus 1 in-route halt at 2400m of 90s -> 150s total halt delay (2.5 minutes).
  const busLoc = { latitude: 12.2045, longitude: 76.6900 }; // 500m
  const targetStop = stops[3]; // CBS at 5000m

  const eta = calculateAdaptiveETA(route, busLoc, targetStop, { confirmedStops: stops });

  assert.strictEqual(eta.isFallback, false);
  assert.strictEqual(eta.stopHaltCount, 2, 'Must detect exactly 2 intermediate stops ahead (Stop 2 and Stop 3)');
  assert.strictEqual(eta.stopHaltDurationSec, 60, '2 intermediate stops @ 30s each = 60s dwell');
  assert.strictEqual(eta.aheadHaltsCount, 1, 'Must detect 1 empirical in-route traffic halt');
  assert.strictEqual(eta.aheadHaltsDurationSec, 90, 'In-route halt duration must be 90s');
  assert.strictEqual(eta.totalHaltSeconds, 150, 'Total halt delay must be 60s + 90s = 150s');
  assert.strictEqual(eta.haltTimeMinutes, 2.5, 'Halt delay in minutes must be 2.5 min');
  assert.ok(eta.movingTimeMinutes > 0, 'Moving time must be calculated');
  assert.ok(eta.etaMinutes >= Math.ceil((eta.movingTimeSeconds + 150) / 60), 'ETA must include total halt delay');
});

test('WP4 Engine 3: Live speed adjustment adapts ETA using measured vehicle speed', () => {
  const route = createMockRoute();
  const stops = createMockStops();
  const busLoc = { latitude: 12.2045, longitude: 76.6900 }; // 500m
  const targetStop = stops[3]; // CBS at 5000m

  // Baseline moving speed is ~30 km/h
  // Case A: Bus moving nominal (30 km/h)
  const etaNominal = calculateAdaptiveETA(route, { ...busLoc, speed: 30 }, targetStop, { confirmedStops: stops });

  // Case B: Bus moving faster in clear corridor (36 km/h)
  const etaFast = calculateAdaptiveETA(route, { ...busLoc, speed: 36 }, targetStop, { confirmedStops: stops });

  // Case C: Bus moving slow in traffic congestion (18 km/h)
  const etaSlow = calculateAdaptiveETA(route, { ...busLoc, speed: 18 }, targetStop, { confirmedStops: stops });

  // Moving time must be faster when vehicle speed is higher
  assert.ok(etaFast.movingTimeSeconds < etaNominal.movingTimeSeconds,
    `Fast moving time (${etaFast.movingTimeSeconds}s) must be less than nominal (${etaNominal.movingTimeSeconds}s)`);
  assert.ok(etaSlow.movingTimeSeconds > etaNominal.movingTimeSeconds,
    `Slow moving time (${etaSlow.movingTimeSeconds}s) must be greater than nominal (${etaNominal.movingTimeSeconds}s)`);

  // Verify status labels
  assert.strictEqual(etaFast.liveSpeedAdjustment.status, 'moving-faster-than-baseline');
  assert.strictEqual(etaSlow.liveSpeedAdjustment.status, 'moving-congested');
  assert.strictEqual(etaFast.liveSpeedAdjustment.applied, true);

  // Case D: Stationary vehicle (speed = 0 km/h, halted at stop or red light)
  // Must NOT divide by zero or yield infinite ETA!
  const etaStationary = calculateAdaptiveETA(route, { ...busLoc, speed: 0 }, targetStop, { confirmedStops: stops });
  assert.strictEqual(etaStationary.liveSpeedAdjustment.status, 'stationary-halt');
  assert.ok(etaStationary.etaMinutes > 0, 'Stationary vehicle ETA must remain valid and finite');
  assert.strictEqual(etaStationary.movingTimeSeconds, etaNominal.movingTimeSeconds,
    'Stationary vehicle preserves empirical baseline moving time for future segments');
});

test('WP4 Engine 4: Placeholder routes keep simple fixed-speed ETA (25 km/h)', () => {
  const demoRoute = {
    _id: 'demo-route-1',
    name: 'Chamundi Express (Demo)',
    dataSource: 'demo',
    stops: [
      { name: 'Palace', latitude: 12.3051, longitude: 76.6552 },
      { name: 'Zoo', latitude: 12.3022, longitude: 76.6668 }
    ]
  };

  const busLoc = { latitude: 12.3051, longitude: 76.6552 };
  const targetStop = { name: 'Zoo', latitude: 12.3022, longitude: 76.6668 };

  const eta = calculateAdaptiveETA(demoRoute, busLoc, targetStop);

  assert.strictEqual(eta.engine, 'placeholder-fixed-speed', 'Demo routes must use placeholder-fixed-speed engine');
  assert.strictEqual(eta.isFallback, true);
  assert.strictEqual(eta.isAdaptive, false);
  assert.strictEqual(eta.sampleCount, 0);
  assert.strictEqual(eta.lowConfidence, true);
  assert.ok(eta.basis.includes('placeholder-speed'), 'Basis must note placeholder-speed');
  assert.ok(eta.etaMinutes > 0, 'ETA must be calculated');
});

test('WP4 Engine 5: Honest labelling: "Calibrated, adaptive ETA (not a trained ML model)"', () => {
  const route = createMockRoute();
  const stops = createMockStops();
  const busLoc = { latitude: 12.2045, longitude: 76.6900, speed: 29 };
  const targetStop = stops[1]; // Stop 2

  const eta = calculateAdaptiveETA(route, busLoc, targetStop, { confirmedStops: stops });

  assert.strictEqual(eta.engine, 'calibrated-adaptive');
  assert.strictEqual(eta.engineName, 'Calibrated, adaptive ETA');
  assert.ok(eta.basis.includes('Calibrated, adaptive ETA'), 'Basis must start with Calibrated, adaptive ETA');
  assert.ok(eta.basis.includes('not a trained ML model'), 'Basis must explicitly state "not a trained ML model"');
  assert.ok(eta.basis.includes('recorded trip'), 'Basis must honestly state recorded trip');
  assert.ok(eta.honestLabelling.includes('Delays come from halts'), 'Honest labelling must mention halts');
});

test('WP4 Engine 6: Function interface preservation for seamless swapping', () => {
  const route = createMockRoute();
  const stops = createMockStops();
  const busLoc = { latitude: 12.2045, longitude: 76.6900 };
  const targetStop = stops[2];

  // Old callers calling calculateProfileETA(route, busLoc, targetStop)
  const profileResult = calculateProfileETA(route, busLoc, targetStop);
  assert.ok(profileResult.etaMinutes > 0);
  assert.strictEqual(profileResult.engine, 'calibrated-adaptive');

  // Direct callers calling calculateAdaptiveETA(route, busLoc, targetStop)
  const adaptiveResult = calculateAdaptiveETA(route, busLoc, targetStop);
  assert.strictEqual(profileResult.etaMinutes, adaptiveResult.etaMinutes);
  assert.strictEqual(profileResult.basis, adaptiveResult.basis);

  // Simple placeholder calculateETA(locA, locB) maintains 3-param signature
  const simpleMinutes = calculateETA(busLoc, { latitude: targetStop.location.latitude, longitude: targetStop.location.longitude });
  assert.ok(typeof simpleMinutes === 'number' && simpleMinutes > 0);
});
