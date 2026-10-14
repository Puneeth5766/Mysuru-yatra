const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const Route = require('../models/Route');
const Stop = require('../models/Stop');
const stopService = require('../services/stopService');
const routeReplayService = require('../services/routeReplayService');
const { calculateProfileETA } = require('../utils/etaCalculator');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

test('WP3 Frontend Integration & Verification Test Suite', async (t) => {
  await mongoose.connect(MONGO_URI);

  const route1851 = await Route.findOne({
    $or: [{ name: 'Depot Route 1851 (Imported)' }, { name: '1851' }]
  });
  assert.ok(route1851, 'Route 1851 must exist in the database');

  // Clean any stray test stops before testing
  await Stop.deleteMany({ route: route1851._id, name: /^TEST/ });

  await t.test('1. Candidate stop suggestions layer', async () => {
    const candidatesResult = await stopService.getCandidateStops(route1851._id);
    assert.ok(candidatesResult.candidateCount > 0, 'Must provide candidate suggestions');
    assert.ok(candidatesResult.candidates.some(c => c.source === 'depot-halt'), 'Must include depot halt suggestions');
    const halt = candidatesResult.candidates.find(c => c.source === 'depot-halt');
    assert.ok(halt.durationFormatted, 'Halt candidate must include duration formatted');
  });

  await t.test('2. Stop snapping, constraints, and error messages', async () => {
    const startVertex = route1851.geometry.vertices[0];
    
    // Add valid TEST stop 1
    const testStop1 = await stopService.createStop(route1851._id, {
      name: 'TEST stop 1',
      nameKannada: 'ಟೆಸ್ಟ್ ನಿಲ್ದಾಣ ೧',
      latitude: startVertex.latitude + 0.0001,
      longitude: startVertex.longitude + 0.0001,
      type: 'terminus',
      confirmed: true
    });
    assert.strictEqual(testStop1.name, 'TEST stop 1');
    assert.ok(testStop1.snapDistanceMeters <= 50, 'Must snap within 50m');

    // 2a. Reject stop > 50m from line
    await assert.rejects(
      async () => {
        await stopService.createStop(route1851._id, {
          name: 'TEST stop far',
          latitude: 12.9716, // Bangalore
          longitude: 77.5946,
          type: 'regular',
          confirmed: true
        });
      },
      /exceeding the allowable 50m limit/
    );

    // 2b. Reject stop < 100m spacing from TEST stop 1
    await assert.rejects(
      async () => {
        await stopService.createStop(route1851._id, {
          name: 'TEST stop close',
          latitude: startVertex.latitude + 0.00015,
          longitude: startVertex.longitude + 0.00015,
          type: 'regular',
          confirmed: true
        });
      },
      /minimum allowed is 100m/
    );

    // 2c. Reject duplicate name
    await assert.rejects(
      async () => {
        const nextVertex = route1851.geometry.vertices[50];
        await stopService.createStop(route1851._id, {
          name: 'TEST stop 1',
          latitude: nextVertex.latitude,
          longitude: nextVertex.longitude,
          type: 'regular',
          confirmed: true
        });
      },
      /already exists on this route/
    );

    // Clean up TEST stop 1
    await Stop.findByIdAndDelete(testStop1._id);
  });

  await t.test('3. CSV dry-run validation with bad row', async () => {
    const startVertex = route1851.geometry.vertices[0];
    const csvContent = 
      "name,nameKannada,latitude,longitude,type,confirmed\n" +
      `TEST valid stop,ಟೆಸ್ಟ್,${startVertex.latitude},${startVertex.longitude},regular,true\n` +
      "TEST bad stop,,12.9716,77.5946,regular,true\n"; // >50m away

    const dryRun = await stopService.bulkImportStopsCSV(route1851._id, csvContent, true);
    assert.strictEqual(dryRun.dryRun, true);
    assert.strictEqual(dryRun.totalRows, 2);
    assert.strictEqual(dryRun.validCount, 1);
    assert.strictEqual(dryRun.errorCount, 1);
    assert.ok(dryRun.rows[1].errors.length > 0, 'Bad row must report errors');
  });

  await t.test('4. Route readiness transition and Profile ETA', async () => {
    // Initial state: 0 stops
    await stopService.syncRouteStops(route1851);
    let currentRoute = await Route.findById(route1851._id);
    assert.strictEqual(currentRoute.stopsPending, true, 'Route with 0 stops must have stopsPending: true');

    // Add 2 stops: Origin & Terminus
    const v0 = route1851.geometry.vertices[0];
    const vEnd = route1851.geometry.vertices[route1851.geometry.vertices.length - 1];

    const stopA = await stopService.createStop(route1851._id, {
      name: 'TEST stop origin',
      latitude: v0.latitude,
      longitude: v0.longitude,
      type: 'terminus',
      confirmed: true
    });

    const stopB = await stopService.createStop(route1851._id, {
      name: 'TEST stop terminus',
      latitude: vEnd.latitude,
      longitude: vEnd.longitude,
      type: 'terminus',
      confirmed: true
    });

    currentRoute = await Route.findById(route1851._id);
    assert.strictEqual(currentRoute.stopsPending, false, 'Route with >= 2 stops must flip to stopsPending: false (Ready)');

    // Profile ETA
    const eta = calculateProfileETA(currentRoute, { latitude: v0.latitude, longitude: v0.longitude }, stopB);
    assert.ok(eta.etaMinutes > 0, 'ETA must be computed');
    assert.ok(eta.basis.includes('recorded trip'), 'ETA basis must honestly mention recorded trip');
    assert.strictEqual(eta.lowConfidence, true, 'Profile with 1 trip must report lowConfidence: true');

    // Delete test stops and verify pending state returns
    await Stop.findByIdAndDelete(stopA._id);
    await Stop.findByIdAndDelete(stopB._id);
    await stopService.syncRouteStops(route1851);

    currentRoute = await Route.findById(route1851._id);
    assert.strictEqual(currentRoute.stopsPending, true, 'Pending state must return after deleting stops');
  });

  await t.test('5. Replay Engine status and controls', async () => {
    await routeReplayService.initData();

    // Verify settings update
    const updated = routeReplayService.updateSettings({
      speedMultiplier: 5,
      compressHalts: true,
      enableReturnLeg: true
    });
    assert.strictEqual(updated.speedMultiplier, 5);
    assert.strictEqual(updated.compressHalts, true);
    assert.strictEqual(updated.enableReturnLeg, true);

    // Verify status format
    const status = routeReplayService.getStatus();
    assert.strictEqual(status.tripDate, '2026-09-01');
    assert.ok(status.totalPings > 400);

    // Clean reset
    routeReplayService.resetState();
  });

  await t.test('6. Public endpoint privacy: Zero raw depot identifiers', async () => {
    const route = await Route.findById(route1851._id);
    const serialized = JSON.stringify(route);

    // Verify raw fields do not leak in client models
    assert.strictEqual(/depot_id/i.test(serialized), false);
    assert.strictEqual(/vmu_id/i.test(serialized), false);
    assert.strictEqual(/schedule_id/i.test(serialized), false);
  });

  await mongoose.disconnect();
});
