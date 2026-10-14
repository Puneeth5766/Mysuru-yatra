const test = require('node:test');
const assert = require('node:assert');

const {
  haversineDistanceMeters,
  calculateImpliedSpeedKmh,
  excelSerialToDate,
  calculatePercentile
} = require('../utils/geoCalculations');

const {
  pseudonymize,
  anonymizeTripExport
} = require('../utils/anonymizer');

const {
  processTripInMemory
} = require('../services/cleaningService');

test('1. Haversine distance against known coordinates', () => {
  // Identical points return 0
  assert.strictEqual(haversineDistanceMeters(12.3051, 76.6552, 12.3051, 76.6552), 0);

  // 1 degree longitude at equator should be approx 111.19 km (111,195 m)
  const equatorDegDist = haversineDistanceMeters(0, 0, 0, 1);
  assert.ok(equatorDegDist > 111000 && equatorDegDist < 111400, `Expected ~111.19 km, got ${equatorDegDist}`);

  // Mysore Palace (12.3051, 76.6552) to Chamundi Hill Temple (12.2724, 76.6710)
  // Distance is approximately 4.01 km
  const mysoreDist = haversineDistanceMeters(12.3051, 76.6552, 12.2724, 76.6710);
  assert.ok(mysoreDist > 3900 && mysoreDist < 4150, `Expected ~4.01 km, got ${mysoreDist}`);
});

test('2. Excel serial date conversion to absolute UTC Date (IST assumption)', () => {
  // 46266.0 is 2026-09-01 00:00:00 IST -> in UTC: 2026-08-31T18:30:00.000Z
  const dateMidnight = excelSerialToDate(46266.0, 5.5);
  assert.strictEqual(dateMidnight.toISOString(), '2026-08-31T18:30:00.000Z');

  // Verify 10-second difference between serial fractions (10s = 10 / 86400 days)
  const d1 = excelSerialToDate(46266.596655092595, 5.5);
  const d2 = excelSerialToDate(46266.596770833334, 5.5);
  const diffSec = Math.round((d2.getTime() - d1.getTime()) / 1000);
  assert.strictEqual(diffSec, 10, 'Expected 10 seconds difference');
});

test('3. Percentile calculations (P10, P50, P90)', () => {
  const sampleSpeeds = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const p10 = calculatePercentile(sampleSpeeds, 10);
  const p50 = calculatePercentile(sampleSpeeds, 50);
  const p90 = calculatePercentile(sampleSpeeds, 90);

  assert.strictEqual(p10, 19);
  assert.strictEqual(p50, 55); // median
  assert.strictEqual(p90, 91);

  // Single element
  assert.strictEqual(calculatePercentile([42], 50), 42);
  // Empty
  assert.strictEqual(calculatePercentile([], 50), 0);
});

test('4. Anonymizer stability and irreversibility', () => {
  const secretA = 'research-secret-A';
  const secretB = 'research-secret-B';

  const busId = 'DEPOT-360';
  const pseudo1 = pseudonymize('BUS', busId, secretA);
  const pseudo2 = pseudonymize('BUS', busId, secretA);
  const pseudoOtherSecret = pseudonymize('BUS', busId, secretB);

  // Stability: identical input and secret gives identical pseudonym
  assert.strictEqual(pseudo1, pseudo2, 'Pseudonym must be stable');
  assert.ok(pseudo1.startsWith('BUS_'), 'Must include entity prefix');

  // Keyed dependency: different secret gives different pseudonym
  assert.notStrictEqual(pseudo1, pseudoOtherSecret, 'Different secret must produce different pseudonym');

  // Export anonymization stripping
  const fakeTrip = {
    _id: 'trip123',
    bus: { busNumber: 'KA-09-F-1234' },
    route: { name: 'Route 1851' },
    source: 'depot-import',
    rawDepotTripDetails: { schedule_id: 1444, depot_id: 3 }
  };
  const fakePings = [
    {
      deviceTimestamp: new Date(),
      latitude: 12.30,
      longitude: 76.69,
      speed: 30,
      heading: 90,
      rawDepotData: { vmu_id: 575, depot_id: 3 }
    }
  ];

  const anonExport = anonymizeTripExport(fakeTrip, fakePings, false);
  assert.ok(anonExport.trip.busPseudonym.startsWith('BUS_'));
  assert.strictEqual(anonExport.trip.rawBusIdentifier, undefined, 'Raw identifier must not leak');
  assert.strictEqual(anonExport.telemetry[0].rawDepotData, undefined, 'Raw telemetry data must not leak');

  // Explicit admin opt-in preserves raw
  const adminExport = anonymizeTripExport(fakeTrip, fakePings, true);
  assert.strictEqual(adminExport.trip.rawBusIdentifier, 'KA-09-F-1234');
  assert.ok(adminExport.telemetry[0].rawDepotData);
});

test('5. Duplicate handling, jump detection, and halt detection in cleaning pipeline', () => {
  const baseTime = 1788220000000; // ms
  const pings = [
    // --- START LAYOVER (40 seconds stationary) ---
    { deviceTimestamp: new Date(baseTime + 0), latitude: 12.2000, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 10000), latitude: 12.2000, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 20000), latitude: 12.2000, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 30000), latitude: 12.2000, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 40000), latitude: 12.2000, longitude: 76.6900, speed: 0 },

    // --- NORMAL MOVING PINGS ---
    { deviceTimestamp: new Date(baseTime + 50000), latitude: 12.2010, longitude: 76.6900, speed: 35 },
    { deviceTimestamp: new Date(baseTime + 60000), latitude: 12.2020, longitude: 76.6900, speed: 35 },

    // --- DUPLICATE TIMESTAMP TEST ---
    // Two pings sharing the exact same timestamp (baseTime + 70000)
    { deviceTimestamp: new Date(baseTime + 70000), latitude: 12.2030, longitude: 76.6900, speed: 35, sourceRowNumber: 8 },
    { deviceTimestamp: new Date(baseTime + 70000), latitude: 12.2030, longitude: 76.6900, speed: 35, sourceRowNumber: 9 },

    // --- IMPOSSIBLE JUMP TEST ---
    // Jumps to latitude 12.5000 in 10 seconds (~33 km in 10s => ~11,880 km/h)
    { deviceTimestamp: new Date(baseTime + 80000), latitude: 12.5000, longitude: 76.6900, speed: 35 },

    // --- IN-ROUTE HALT (50 seconds stationary) ---
    { deviceTimestamp: new Date(baseTime + 90000), latitude: 12.2040, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 100000), latitude: 12.2040, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 110000), latitude: 12.2040, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 120000), latitude: 12.2040, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 130000), latitude: 12.2040, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 140000), latitude: 12.2040, longitude: 76.6900, speed: 0 },

    // --- MOVING ---
    { deviceTimestamp: new Date(baseTime + 150000), latitude: 12.2050, longitude: 76.6900, speed: 30 },

    // --- TERMINUS LAYOVER (30 seconds stationary at end) ---
    { deviceTimestamp: new Date(baseTime + 160000), latitude: 12.2060, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 170000), latitude: 12.2060, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 180000), latitude: 12.2060, longitude: 76.6900, speed: 0 },
    { deviceTimestamp: new Date(baseTime + 190000), latitude: 12.2060, longitude: 76.6900, speed: 0 }
  ];

  const { cleanedPings, halts, summary } = processTripInMemory(pings);

  // 1. Check duplicate handling
  assert.strictEqual(summary.qualityCounts.duplicateTimestamps, 1, 'Must detect exactly 1 duplicate timestamp');
  const dupePings = cleanedPings.filter(p => p.timestampMs === baseTime + 70000);
  assert.strictEqual(dupePings.length, 2, 'Both duplicate pings must be stored and preserved');
  assert.strictEqual(dupePings[0].flags.duplicateTimestamp, false, 'First duplicate ping kept usable');
  assert.strictEqual(dupePings[1].flags.duplicateTimestamp, true, 'Second duplicate ping flagged');
  assert.strictEqual(dupePings[1].flags.usable, false, 'Duplicate ping marked unusable');

  // 2. Check impossible jump detection
  assert.strictEqual(summary.qualityCounts.impossibleJumps, 1, 'Must flag impossible jump');
  const jumpPing = cleanedPings.find(p => p.latitude === 12.5000);
  assert.ok(jumpPing.flags.impossibleJump, 'Jump ping must have impossibleJump flag');
  assert.strictEqual(jumpPing.flags.usable, false, 'Jump ping must not be usable');

  // 3. Check halt detection (3 halts expected: start-layover, in-route, terminus-layover)
  assert.strictEqual(halts.length, 3, `Expected 3 halts, found ${halts.length}`);
  assert.strictEqual(halts[0].layoverType, 'start-layover');
  assert.strictEqual(halts[0].durationSeconds, 40);
  assert.strictEqual(halts[0].isTerminusLayover, true);

  assert.strictEqual(halts[1].layoverType, 'in-route');
  assert.strictEqual(halts[1].durationSeconds, 50);
  assert.strictEqual(halts[1].isTerminusLayover, false);

  assert.strictEqual(halts[2].layoverType, 'terminus-layover');
  assert.strictEqual(halts[2].durationSeconds, 30);
  assert.strictEqual(halts[2].isTerminusLayover, true);
});
