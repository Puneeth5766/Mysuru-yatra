const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Route = require('../models/Route');
const Bus = require('../models/Bus');
const Driver = require('../models/Driver');
const Trip = require('../models/Trip');
const Booking = require('../models/Booking');
const Alert = require('../models/Alert');
const driverController = require('../controllers/driverController');
const driverCodeController = require('../controllers/driverCodeController');
const exportController = require('../controllers/exportController');
const busController = require('../controllers/busController');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

describe('WP8: Admin Console Completion (Fleet, Drivers, Assignment & Export)', () => {
  let testRoute = null;
  let testBus = null;
  let testDriver = null;

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(MONGO_URI);
    }

    // Ensure a test route exists
    testRoute = await Route.findOne({ name: 'Chamundi Express (Demo)' });
    if (!testRoute) {
      testRoute = await Route.create({
        name: 'Chamundi Express (Demo)',
        displayName: 'Chamundi Express (Demo)',
        startPoint: 'Mysore Palace',
        endPoint: 'Chamundi Hill Temple',
        stops: [
          { name: 'Mysore Palace', latitude: 12.3051, longitude: 76.6552 },
          { name: 'Chamundi Hill Temple', latitude: 12.2724, longitude: 76.6710 }
        ]
      });
    }

    // Ensure a clean test bus exists
    await Bus.deleteOne({ busNumber: 'KA-09-TEST-8001' });
    testBus = await Bus.create({
      busNumber: 'KA-09-TEST-8001',
      capacity: 42,
      assignedRoute: testRoute._id,
      status: 'active',
      liveStatus: 'simulated',
      currentLocation: {
        latitude: 12.3051,
        longitude: 76.6552,
        speed: 29.5,
        bearing: 140,
        source: 'simulated',
        updatedAt: new Date()
      }
    });

    // Clean up test driver
    await Driver.deleteOne({ badgeNumber: 'DRV-TEST-888' });
  });

  after(async () => {
    // Cleanup created test documents
    if (testBus) await Bus.deleteOne({ _id: testBus._id });
    if (testDriver) await Driver.deleteOne({ _id: testDriver._id });
    await Driver.deleteOne({ badgeNumber: 'DRV-TEST-888' });
    await Driver.deleteOne({ badgeNumber: 'DRV-TEST-999' });
    await Bus.deleteOne({ busNumber: 'KA-09-TEST-8001' });

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  // TEST 1: Fleet Matrix and Categorization
  it('1. Fleet dashboard lists buses with liveStatus, operating modes, and populated references', async () => {
    const req = {};
    let status = null;
    let jsonResult = null;

    const res = {
      status(code) { status = code; return this; },
      json(data) { jsonResult = data; return this; }
    };

    await busController.getBuses(req, res);

    assert.strictEqual(status, 200);
    assert(Array.isArray(jsonResult), 'Should return an array of buses');
    assert(jsonResult.length >= 1, 'Should contain at least one bus');

    const found = jsonResult.find(b => b.busNumber === 'KA-09-TEST-8001');
    assert(found, 'Should find newly created test bus');
    assert.strictEqual(found.capacity, 42);
    assert.strictEqual(found.status, 'active');
    assert.strictEqual(found.liveStatus, 'simulated');
    assert(found.assignedRoute, 'Route should be populated');
    assert.strictEqual(found.assignedRoute.name, 'Chamundi Express (Demo)');
  });

  // TEST 2: Driver CRUD: Register Driver
  it('2. Admin registers a new driver with badge, contact, and shift', async () => {
    const req = {
      body: {
        name: 'Basavaraju M',
        nameKannada: 'ಬಸವರಾಜು ಎಂ',
        badgeNumber: 'DRV-TEST-888',
        phone: '+91 98450 99999',
        licenseNumber: 'KA-09-2015-0099881',
        shift: 'morning',
        experienceYears: 7,
        notes: 'Test Mysore city transit driver'
      }
    };

    let status = null;
    let jsonResult = null;

    const res = {
      status(code) { status = code; return this; },
      json(data) { jsonResult = data; return this; }
    };

    await driverController.createDriver(req, res);

    assert.strictEqual(status, 201);
    assert(jsonResult._id, 'Driver should have an _id');
    assert.strictEqual(jsonResult.badgeNumber, 'DRV-TEST-888');
    assert.strictEqual(jsonResult.status, 'available');
    assert.strictEqual(jsonResult.shift, 'morning');

    testDriver = jsonResult;
  });

  // TEST 3: Duplicate Badge Rejection
  it('3. Driver registration rejects duplicate badge number with 400', async () => {
    const req = {
      body: {
        name: 'Another Driver',
        badgeNumber: 'DRV-TEST-888',
        phone: '+91 98450 11111'
      }
    };

    let status = null;
    let jsonResult = null;

    const res = {
      status(code) { status = code; return this; },
      json(data) { jsonResult = data; return this; }
    };

    await driverController.createDriver(req, res);

    assert.strictEqual(status, 400);
    assert(jsonResult.message.includes('already exists'));
  });

  // TEST 4: Bus-to-Driver Atomic Assignment
  it('4. Admin assigns driver to bus atomically linking bidirectional references', async () => {
    const req = {
      body: {
        driverId: testDriver._id.toString(),
        busId: testBus._id.toString()
      }
    };

    let status = null;
    let jsonResult = null;

    const res = {
      status(code) { status = code; return this; },
      json(data) { jsonResult = data; return this; }
    };

    await driverController.assignDriverToBus(req, res);

    assert.strictEqual(status, 200);
    assert(jsonResult.message.includes('successfully assigned'));

    // Verify driver state
    assert.strictEqual(jsonResult.driver.status, 'assigned');
    assert(jsonResult.driver.assignedBus, 'Driver should have assignedBus');
    assert.strictEqual(jsonResult.driver.assignedBus.busNumber, 'KA-09-TEST-8001');

    // Verify bus state
    assert(jsonResult.bus.assignedDriver, 'Bus should have assignedDriver');
    assert.strictEqual(jsonResult.bus.assignedDriver.name, 'Basavaraju M');

    // Verify database persisted values
    const dbBus = await Bus.findById(testBus._id);
    assert.strictEqual(dbBus.assignedDriver.toString(), testDriver._id.toString());

    const dbDriver = await Driver.findById(testDriver._id);
    assert.strictEqual(dbDriver.assignedBus.toString(), testBus._id.toString());
  });

  // TEST 5: Driver Unassignment
  it('5. Admin unassigns driver from bus, setting driver to available and clearing bus assignment', async () => {
    const req = {
      body: {
        driverId: testDriver._id.toString()
      }
    };

    let status = null;
    let jsonResult = null;

    const res = {
      status(code) { status = code; return this; },
      json(data) { jsonResult = data; return this; }
    };

    await driverController.unassignDriver(req, res);

    assert.strictEqual(status, 200);

    const dbDriver = await Driver.findById(testDriver._id);
    assert.strictEqual(dbDriver.assignedBus, null);
    assert.strictEqual(dbDriver.status, 'available');

    const dbBus = await Bus.findById(testBus._id);
    assert.strictEqual(dbBus.assignedDriver, null);
  });

  // TEST 6: Driver Code Generation and Revocation
  it('6. Admin generates formatted driver access code and revokes access cleanly', async () => {
    // Generate code
    const genReq = { params: { id: testBus._id.toString() } };
    let genStatus = null;
    let genResult = null;

    const genRes = {
      status(code) { genStatus = code; return this; },
      json(data) { genResult = data; return this; }
    };

    await driverCodeController.generateDriverCode(genReq, genRes);

    assert.strictEqual(genStatus, 200);
    assert(genResult.driverCode, 'Must return plain driver code once');
    assert.match(genResult.driverCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'Code should be formatted as 4-4 for readability');

    // Verify Bus record
    const busWithCode = await Bus.findById(testBus._id).select('+driverAccessCodeHash');
    assert.strictEqual(busWithCode.hasDriverCode, true);
    assert(busWithCode.driverAccessCodeHash, 'Hash should be saved in DB');
    assert.notStrictEqual(busWithCode.driverAccessCodeHash, genResult.driverCode, 'Must NOT store plain text code');

    // Revoke code
    const revReq = { params: { id: testBus._id.toString() } };
    let revStatus = null;
    let revResult = null;

    const revRes = {
      status(code) { revStatus = code; return this; },
      json(data) { revResult = data; return this; }
    };

    await driverCodeController.revokeDriverCode(revReq, revRes);

    assert.strictEqual(revStatus, 200);
    assert(revResult.message.includes('revoked successfully'));

    const busRevoked = await Bus.findById(testBus._id).select('+driverAccessCodeHash');
    assert.strictEqual(busRevoked.hasDriverCode, false);
    assert.strictEqual(busRevoked.driverAccessCodeHash, null);
  });

  // TEST 7: Data Export Summary & Live Counts
  it('7. Export summary endpoint provides live counts across all operational datasets', async () => {
    const req = {};
    let status = null;
    let jsonResult = null;

    const res = {
      status(code) { status = code; return this; },
      json(data) { jsonResult = data; return this; }
    };

    await exportController.getExportSummary(req, res);

    assert.strictEqual(status, 200);
    assert(Array.isArray(jsonResult.datasets), 'Should return datasets array');

    const types = jsonResult.datasets.map(d => d.type);
    assert(types.includes('fleet'), 'Should include fleet dataset');
    assert(types.includes('drivers'), 'Should include drivers dataset');
    assert(types.includes('trips'), 'Should include trips dataset');
    assert(types.includes('bookings'), 'Should include bookings dataset');
    assert(types.includes('alerts'), 'Should include alerts dataset');
    assert(types.includes('stops'), 'Should include stops dataset');
  });

  // TEST 8: Data Export CSV Generation with UTF-8 BOM and RFC 4180 Escaping
  it('8. Operations data export generates valid Excel-ready UTF-8 CSV with headers and data', async () => {
    const req = {
      params: { type: 'fleet' },
      query: { format: 'csv' }
    };

    let status = null;
    let sentBody = null;
    const headers = {};

    const res = {
      setHeader(key, val) { headers[key] = val; },
      status(code) { status = code; return this; },
      send(data) { sentBody = data; return this; }
    };

    await exportController.exportData(req, res);

    assert.strictEqual(status, 200);
    assert.strictEqual(headers['Content-Type'], 'text/csv; charset=utf-8');
    assert(headers['Content-Disposition'].includes('attachment; filename='), 'Should trigger download header');

    // Verify UTF-8 BOM (\uFEFF)
    assert(sentBody.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM for Excel Kannada compatibility');

    // Verify Header Row
    assert(sentBody.includes('Bus Unit ID'), 'CSV must contain Bus Unit ID header');
    assert(sentBody.includes('Operating Mode'), 'CSV must contain Operating Mode header');
    assert(sentBody.includes('Assigned Route'), 'CSV must contain Assigned Route header');

    // Verify Data Row contains test bus
    assert(sentBody.includes('KA-09-TEST-8001'), 'CSV must include test bus record');
  });

  // TEST 9: Data Export JSON Endpoint
  it('9. Operations data export generates structured JSON metadata and records', async () => {
    const req = {
      params: { type: 'drivers' },
      query: { format: 'json' }
    };

    let status = null;
    let jsonResult = null;
    const headers = {};

    const res = {
      setHeader(key, val) { headers[key] = val; },
      status(code) { status = code; return this; },
      json(data) { jsonResult = data; return this; }
    };

    await exportController.exportData(req, res);

    assert.strictEqual(status, 200);
    assert.strictEqual(headers['Content-Type'], 'application/json');
    assert.strictEqual(jsonResult.dataset, 'drivers');
    assert(Array.isArray(jsonResult.data), 'JSON export must contain data array');
    assert(jsonResult.count >= 1, 'Should have at least one driver record');
  });
});
