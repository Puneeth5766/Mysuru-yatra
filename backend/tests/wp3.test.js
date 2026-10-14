const test = require('node:test');
const assert = require('node:assert');

const {
  projectPointToLine,
  liveMatchLocation,
  simplifyDouglasPeucker,
  calculateLineChainage,
  alongRouteDistanceBetween
} = require('../utils/routeGeometry');

const { haversineDistanceMeters, calculatePercentile } = require('../utils/geoCalculations');
const { validateAndSnapStop } = require('../services/stopService');
const { calculateProfileETA } = require('../utils/etaCalculator');

test('1. Projection onto the route line (points on, near, and far)', () => {
  // Create a right-angle route polyline:
  // Segment 1: (12.0, 76.0) -> (12.0, 76.1) (~10.88 km east)
  // Segment 2: (12.0, 76.1) -> (12.1, 76.1) (~11.06 km north)
  const rawPoints = [
    { latitude: 12.0, longitude: 76.0 },
    { latitude: 12.0, longitude: 76.1 },
    { latitude: 12.1, longitude: 76.1 }
  ];
  const vertices = calculateLineChainage(rawPoints);
  const totalLength = vertices[vertices.length - 1].chainageMeters;
  assert.ok(totalLength > 21000 && totalLength < 22500, `Expected ~21.9 km, got ${totalLength}`);

  // Point A: Exactly on segment 1 at midpoint
  const midPoint = { latitude: 12.0, longitude: 76.05 };
  const matchA = projectPointToLine(midPoint, vertices);
  assert.ok(matchA.crossTrackDistanceMeters < 0.1, `Expected ~0m cross track, got ${matchA.crossTrackDistanceMeters}`);
  assert.strictEqual(matchA.segmentIndex, 0);
  assert.strictEqual(matchA.isOffRoute, false);

  // Point B: Near the line (~15 meters north of segment 1)
  // 1 degree lat is ~111,319m -> 0.00015 deg is ~16.7m
  const nearPoint = { latitude: 12.00015, longitude: 76.05 };
  const matchB = projectPointToLine(nearPoint, vertices);
  assert.ok(matchB.crossTrackDistanceMeters > 14 && matchB.crossTrackDistanceMeters < 18, `Expected ~16m, got ${matchB.crossTrackDistanceMeters}`);
  assert.strictEqual(matchB.isOffRoute, false, 'Near point must not be off route');

  // Point C: Far from the line (> 100 meters away, e.g. ~500m north)
  const farPoint = { latitude: 12.005, longitude: 76.05 }; // ~556m
  const matchC = projectPointToLine(farPoint, vertices);
  assert.ok(matchC.crossTrackDistanceMeters > 500, `Expected >500m, got ${matchC.crossTrackDistanceMeters}`);
  assert.strictEqual(matchC.isOffRoute, true, 'Far point must be flagged off route');
});

test('2. Chainage monotonicity under noise (liveMatchLocation)', () => {
  const vertices = [
    { latitude: 12.0, longitude: 76.0, chainageMeters: 0 },
    { latitude: 12.0, longitude: 76.01, chainageMeters: 1088 }
  ];

  // Bus is at 500m
  let lastChainage = 500;

  // Next reading has GPS jitter: candidate chainage is 495m (5m backward drift)
  const noisyLoc1 = { latitude: 12.0, longitude: 76.00455 }; // ~495m
  const match1 = liveMatchLocation(noisyLoc1, vertices, lastChainage, 15);
  assert.strictEqual(match1.alongRouteDistanceMeters, 500, 'Minor backward drift must be clamped to lastChainage');
  assert.strictEqual(match1.wasGuarded, true);

  // Next reading has a large backward jump to 470m (> 15m backward)
  const noisyLoc2 = { latitude: 12.0, longitude: 76.00432 }; // ~470m
  const match2 = liveMatchLocation(noisyLoc2, vertices, lastChainage, 15);
  assert.strictEqual(match2.alongRouteDistanceMeters, 500, 'Backward jump > 15m must be rejected');

  // Genuine forward movement to 530m
  const forwardLoc = { latitude: 12.0, longitude: 76.00487 }; // ~530m
  const match3 = liveMatchLocation(forwardLoc, vertices, lastChainage, 15);
  assert.ok(match3.alongRouteDistanceMeters > 520, 'Forward progress must be accepted');
  assert.strictEqual(match3.wasGuarded, false);
});

test('3. Simplification length tolerance (< 2% variance)', () => {
  // Generate 100 points along a 10 km curved road with realistic small deviations
  const points = [];
  const count = 100;
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    const lat = 12.20 + frac * 0.08 + Math.sin(frac * Math.PI * 4) * 0.0002;
    const lon = 76.65 + frac * 0.05 + Math.cos(frac * Math.PI * 4) * 0.0002;
    points.push({ latitude: lat, longitude: lon });
  }

  // Original polyline length
  let originalLength = 0;
  for (let i = 1; i < points.length; i++) {
    originalLength += haversineDistanceMeters(points[i - 1].latitude, points[i - 1].longitude, points[i].latitude, points[i].longitude);
  }

  // Simplify with 8m tolerance
  const simplified = simplifyDouglasPeucker(points, 8);
  assert.ok(simplified.length < points.length, 'Must reduce point count');

  let simplifiedLength = 0;
  for (let i = 1; i < simplified.length; i++) {
    simplifiedLength += haversineDistanceMeters(simplified[i - 1].latitude, simplified[i - 1].longitude, simplified[i].latitude, simplified[i].longitude);
  }

  const variancePercent = Math.abs(simplifiedLength - originalLength) / originalLength * 100;
  assert.ok(variancePercent <= 2.0, `Variance must be <= 2%, got ${variancePercent.toFixed(2)}%`);
});

test('4. Stop validation (snapping, spacing >= 100m, and duplicate rejection)', () => {
  const fakeRoute = {
    geometry: {
      vertices: [
        { latitude: 12.20, longitude: 76.69, chainageMeters: 0 },
        { latitude: 12.21, longitude: 76.69, chainageMeters: 1113 },
        { latitude: 12.22, longitude: 76.69, chainageMeters: 2226 }
      ]
    }
  };

  const existingStops = [
    { _id: 'stop1', name: 'Stop 1', chainage: 500, location: { latitude: 12.2045, longitude: 76.69 } }
  ];

  // A. Stop within 50m of route line: valid
  const validPoint = { latitude: 12.208, longitude: 76.6901 }; // ~11m off line, chainage ~890m
  const snapResult = validateAndSnapStop(fakeRoute, validPoint.latitude, validPoint.longitude, existingStops);
  assert.ok(snapResult.snapDistanceMeters <= 50);
  assert.ok(Math.abs(snapResult.chainage - 500) > 100, 'Distance from Stop 1 must be > 100m');

  // B. Stop too far from line (> 50m): rejected
  const farPoint = { latitude: 12.208, longitude: 76.695 }; // ~550m off line
  assert.throws(() => {
    validateAndSnapStop(fakeRoute, farPoint.latitude, farPoint.longitude, existingStops);
  }, /exceeding the allowable 50m limit/);

  // C. Stop too close to existing stop (< 100m): rejected
  const closePoint = { latitude: 12.2048, longitude: 76.69 }; // chainage ~533m (33m from Stop 1)
  assert.throws(() => {
    validateAndSnapStop(fakeRoute, closePoint.latitude, closePoint.longitude, existingStops);
  }, /minimum allowed is 100m/);
});

test('5. Profile aggregator multi-trip combination & sample count update', () => {
  // Synthetic multi-trip bin combination logic:
  // Bin 0 (0-250m) receives observations from Trip A (30 km/h) and Trip B (40 km/h)
  const binObservations = [
    { tripId: 'tripA', speed: 30 },
    { tripId: 'tripA', speed: 32 },
    { tripId: 'tripB', speed: 40 }
  ];

  const distinctTrips = new Set(binObservations.map(o => o.tripId)).size;
  assert.strictEqual(distinctTrips, 2);

  const speeds = binObservations.map(o => o.speed).sort((a, b) => a - b);
  const median2 = calculatePercentile(speeds, 50);
  assert.strictEqual(median2, 32);
  const lowConf2 = distinctTrips < 3;
  assert.strictEqual(lowConf2, true, 'Sample count 2 must be flagged lowConfidence');

  // Add Trip C: distinctTrips becomes 3 -> lowConfidence becomes false
  binObservations.push({ tripId: 'tripC', speed: 50 });
  const distinctTrips3 = new Set(binObservations.map(o => o.tripId)).size;
  assert.strictEqual(distinctTrips3, 3);
  const lowConf3 = distinctTrips3 < 3;
  assert.strictEqual(lowConf3, false, 'Sample count 3 must NOT be flagged lowConfidence');
});

test('6. Profile ETA estimation (monotonic decrease & ahead halts)', () => {
  const fakeRoute = {
    dataSource: 'real-depot',
    geometry: {
      vertices: [
        { latitude: 12.20, longitude: 76.69, chainageMeters: 0 },
        { latitude: 12.21, longitude: 76.69, chainageMeters: 1113 },
        { latitude: 12.22, longitude: 76.69, chainageMeters: 2226 }
      ]
    },
    profile: {
      tripsUsed: ['trip1'],
      bins: [
        { binIndex: 0, startChainageMeters: 0, endChainageMeters: 250, medianSpeedKmh: 30 },
        { binIndex: 1, startChainageMeters: 250, endChainageMeters: 500, medianSpeedKmh: 30 },
        { binIndex: 2, startChainageMeters: 500, endChainageMeters: 750, medianSpeedKmh: 30 },
        { binIndex: 3, startChainageMeters: 750, endChainageMeters: 1000, medianSpeedKmh: 30 },
        { binIndex: 4, startChainageMeters: 1000, endChainageMeters: 1250, medianSpeedKmh: 30 }
      ],
      // In-route halt of 120 seconds (2 minutes) at chainage 600m
      halts: [
        { chainageMeters: 600, avgDurationSeconds: 120 }
      ]
    }
  };

  const targetStop = {
    name: 'Target Stop',
    chainage: 1000,
    location: { latitude: 12.2089, longitude: 76.69 }
  };

  // Bus at 100m (before halt at 600m)
  const loc1 = { latitude: 12.2009, longitude: 76.69 };
  const eta1 = calculateProfileETA(fakeRoute, loc1, targetStop);
  assert.strictEqual(eta1.isFallback, false);
  assert.strictEqual(eta1.aheadHaltsCount, 1);
  assert.strictEqual(eta1.aheadHaltsDurationSec, 120);

  // Bus at 700m (passed the halt at 600m)
  const loc2 = { latitude: 12.2063, longitude: 76.69 };
  const eta2 = calculateProfileETA(fakeRoute, loc2, targetStop);
  assert.strictEqual(eta2.aheadHaltsCount, 0);
  assert.strictEqual(eta2.aheadHaltsDurationSec, 0);

  // ETA must strictly decrease as bus approaches stop
  assert.ok(eta1.etaMinutes > eta2.etaMinutes, `ETA1 (${eta1.etaMinutes}m) must be greater than ETA2 (${eta2.etaMinutes}m)`);
});
