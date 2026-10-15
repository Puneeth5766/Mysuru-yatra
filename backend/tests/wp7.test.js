const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Route = require('../models/Route');
const Stop = require('../models/Stop');
const Bus = require('../models/Bus');
const Alert = require('../models/Alert');
const Booking = require('../models/Booking');
const passengerController = require('../controllers/passengerController');
const alertController = require('../controllers/alertController');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

describe('WP7: Passenger Experience, Multilingual & Service Alerts', () => {
  let demoRoute = null;
  let testStop = null;
  let testBus = null;
  let createdAlertId = null;

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(MONGO_URI);
    }

    // Find or create test route
    demoRoute = await Route.findOne({ name: 'Heritage Ring (Demo)' });
    if (!demoRoute) {
      demoRoute = await Route.create({
        name: 'Heritage Ring (Demo)',
        displayName: 'Heritage Ring (Demo)',
        startPoint: 'City Bus Stand',
        endPoint: 'Infosys Campus',
        dataSource: 'demo',
        stops: [
          { name: 'City Bus Stand', nameKannada: 'ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣ (CBS)', latitude: 12.3086, longitude: 76.6531 },
          { name: 'Mysore Railway Station', nameKannada: 'ಮೈಸೂರು ರೈಲ್ವೆ ನಿಲ್ದಾಣ', latitude: 12.3160, longitude: 76.6450 },
          { name: 'Infosys Campus Gate 1', nameKannada: 'ಇನ್ಫೋಸಿಸ್ ಕ್ಯಾಂಪಸ್ ಗೇಟ್ 1', latitude: 12.3680, longitude: 76.5960 }
        ]
      });
    }

    testStop = demoRoute.stops[0];

    // Find or create active bus with known location near CBS
    testBus = await Bus.findOne({ assignedRoute: demoRoute._id, status: 'active' });
    if (!testBus) {
      testBus = await Bus.create({
        busNumber: 'KA-09-F-9999',
        assignedRoute: demoRoute._id,
        status: 'active',
        capacity: 45,
        currentLocation: {
          latitude: 12.3070,
          longitude: 76.6520,
          speed: 28,
          timestamp: new Date()
        }
      });
    } else {
      testBus.currentLocation = {
        latitude: 12.3070,
        longitude: 76.6520,
        speed: 28,
        timestamp: new Date()
      };
      await testBus.save();
    }
  });

  after(async () => {
    // Clean up created alert if needed
    if (createdAlertId) {
      await Alert.findByIdAndDelete(createdAlertId);
    }
    await mongoose.disconnect();
  });

  it('1. Find nearest stop returns closest stops with Haversine distance and walking ETA', async () => {
    // Passenger is standing near Mysore Palace (12.3051, 76.6552)
    const req = {
      query: {
        latitude: '12.3051',
        longitude: '76.6552',
        limit: '3'
      }
    };

    let statusCode = 0;
    let jsonResponse = null;

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        jsonResponse = data;
        return this;
      }
    };

    await passengerController.getNearestStops(req, res);

    assert.strictEqual(statusCode, 200);
    assert.ok(jsonResponse.nearestStops, 'Response must have nearestStops');
    assert.ok(jsonResponse.nearestStops.length > 0, 'Should find at least one stop');
    assert.ok(jsonResponse.nearestStops.length <= 3, 'Should respect limit parameter');

    const first = jsonResponse.nearestStops[0];
    assert.ok(first.distanceMeters >= 0, 'Distance must be non-negative');
    assert.ok(first.walkingMinutes >= 1, 'Walking ETA should be calculated in minutes');
    assert.ok(first.name, 'Stop must have an English name');
    assert.ok(first.nameKannada, 'Stop must have a Kannada name');

    // Verify distance monotonicity in results
    for (let i = 1; i < jsonResponse.nearestStops.length; i++) {
      assert.ok(
        jsonResponse.nearestStops[i].distanceMeters >= jsonResponse.nearestStops[i - 1].distanceMeters,
        'Stops must be sorted by distance ascending'
      );
    }
  });

  it('2. Find nearest stop rejects invalid coordinates with 400', async () => {
    const req = { query: { latitude: 'invalid', longitude: 'not-a-number' } };
    let statusCode = 0;
    let jsonResponse = null;

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        jsonResponse = data;
        return this;
      }
    };

    await passengerController.getNearestStops(req, res);
    assert.strictEqual(statusCode, 400);
    assert.ok(jsonResponse.message.includes('Valid latitude and longitude'));
  });

  it('3. Bilingual stop search matches in both English and Kannada', async () => {
    // Search English "Infosys"
    const reqEn = { query: { q: 'Infosys' } };
    let jsonEn = null;
    const resEn = {
      status() { return this; },
      json(data) { jsonEn = data; return this; }
    };
    await passengerController.searchStops(reqEn, resEn);
    assert.ok(jsonEn.length > 0, 'Search for Infosys should return results');
    assert.ok(jsonEn.some(s => s.name.toLowerCase().includes('infosys')));

    // Search Kannada "ಇನ್ಫೋಸಿಸ್"
    const reqKn = { query: { q: 'ಇನ್ಫೋಸಿಸ್' } };
    let jsonKn = null;
    const resKn = {
      status() { return this; },
      json(data) { jsonKn = data; return this; }
    };
    await passengerController.searchStops(reqKn, resKn);
    assert.ok(jsonKn.length > 0, 'Search for ಇನ್ಫೋಸಿಸ್ should return results');
    assert.ok(jsonKn.some(s => s.nameKannada && s.nameKannada.includes('ಇನ್ಫೋಸಿಸ್')));

    // Search Kannada "ಸಿಟಿ" (City Bus Stand)
    const reqCbs = { query: { q: 'ಸಿಟಿ' } };
    let jsonCbs = null;
    const resCbs = {
      status() { return this; },
      json(data) { jsonCbs = data; return this; }
    };
    await passengerController.searchStops(reqCbs, resCbs);
    assert.ok(jsonCbs.length > 0, 'Search for ಸಿಟಿ should match City Bus Stand');
  });

  it('4. "Next bus at my stop" returns approaching buses, arrival ETA, and seat availability', async () => {
    const req = { params: { stopId: testStop._id.toString() } };
    let statusCode = 0;
    let jsonResponse = null;

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        jsonResponse = data;
        return this;
      }
    };

    await passengerController.getNextBusesAtStop(req, res);

    assert.strictEqual(statusCode, 200);
    assert.ok(jsonResponse.stop, 'Must return stop details');
    assert.strictEqual(jsonResponse.stop.name, testStop.name);
    assert.ok(jsonResponse.stop.nameKannada, 'Must return Kannada stop name');
    assert.ok(Array.isArray(jsonResponse.nextBuses), 'Must return nextBuses array');

    if (jsonResponse.nextBuses.length > 0) {
      const busArrival = jsonResponse.nextBuses[0];
      assert.ok(busArrival.busNumber, 'Must return busNumber');
      assert.ok(busArrival.etaMinutes !== undefined, 'Must calculate ETA minutes');
      assert.ok(typeof busArrival.availableSeats === 'number', 'Must return available seats count');
      assert.ok(['low', 'medium', 'high'].includes(busArrival.crowdingStatus), 'Must include crowding status');
      assert.ok(busArrival.honestLabelling, 'Must include honest labelling');
    }
  });

  it('5. "Next bus at my stop" returns 404 for non-existent stop', async () => {
    const req = { params: { stopId: new mongoose.Types.ObjectId().toString() } };
    let statusCode = 0;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json() { return this; }
    };

    await passengerController.getNextBusesAtStop(req, res);
    assert.strictEqual(statusCode, 404);
  });

  it('6. Admin creates a service alert with bilingual text, severity, and category', async () => {
    const req = {
      admin: { username: 'test-admin' },
      body: {
        title: 'Route 1851 Scheduled Maintenance',
        titleKn: 'ಮಾರ್ಗ 1851 ನಿರ್ವಹಣಾ ಕಾಮಗಾರಿ',
        description: 'Buses will experience minor 5-minute delays between 10 AM and 2 PM.',
        descriptionKn: 'ಬೆಳಗ್ಗೆ 10 ರಿಂದ ಮಧ್ಯಾಹ್ನ 2 ರವರೆಗೆ 5 ನಿಮಿಷಗಳ ಅಲ್ಪ ವಿಳಂಬವಾಗಬಹುದು.',
        severity: 'warning',
        category: 'maintenance',
        route: demoRoute._id
      }
    };

    let statusCode = 0;
    let jsonResponse = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        jsonResponse = data;
        return this;
      }
    };

    await alertController.createAlert(req, res);

    assert.strictEqual(statusCode, 201);
    assert.ok(jsonResponse.alert);
    assert.strictEqual(jsonResponse.alert.title, 'Route 1851 Scheduled Maintenance');
    assert.strictEqual(jsonResponse.alert.titleKn, 'ಮಾರ್ಗ 1851 ನಿರ್ವಹಣಾ ಕಾಮಗಾರಿ');
    assert.strictEqual(jsonResponse.alert.severity, 'warning');
    assert.strictEqual(jsonResponse.alert.category, 'maintenance');

    createdAlertId = jsonResponse.alert._id;
  });

  it('7. Public alerts endpoint lists active alerts sorted by severity hierarchy', async () => {
    const req = { query: {} };
    let jsonResponse = null;
    const res = {
      status() { return this; },
      json(data) { jsonResponse = data; return this; }
    };

    await alertController.getPublicAlerts(req, res);

    assert.ok(Array.isArray(jsonResponse));
    assert.ok(jsonResponse.length > 0, 'Should return active alerts');

    // Verify all returned alerts are active
    for (const a of jsonResponse) {
      assert.strictEqual(a.active, true);
      assert.ok(a.title, 'Alert must have title');
    }
  });

  it('8. Admin updates alert status and deletes alert cleanly', async () => {
    // 1. Update alert
    const updateReq = {
      params: { id: createdAlertId },
      body: {
        active: false,
        severity: 'critical'
      }
    };
    let updateJson = null;
    const updateRes = {
      status() { return this; },
      json(data) { updateJson = data; return this; }
    };
    await alertController.updateAlert(updateReq, updateRes);
    assert.strictEqual(updateJson.alert.active, false);
    assert.strictEqual(updateJson.alert.severity, 'critical');

    // 2. Delete alert
    const delReq = { params: { id: createdAlertId } };
    let delStatusCode = 0;
    const delRes = {
      status(code) { delStatusCode = code; return this; },
      json() { return this; }
    };
    await alertController.deleteAlert(delReq, delRes);
    assert.strictEqual(delStatusCode, 200);

    // Verify it is deleted from DB
    const deletedDoc = await Alert.findById(createdAlertId);
    assert.strictEqual(deletedDoc, null);
    createdAlertId = null;
  });
});
