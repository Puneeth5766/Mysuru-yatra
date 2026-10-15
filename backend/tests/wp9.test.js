const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const {
  JWT_SECRET,
  JWT_ADMIN_EXPIRY,
  JWT_DRIVER_EXPIRY,
  ALLOWED_ORIGINS
} = require('../config/env');

const authMiddleware = require('../middleware/authMiddleware');
const driverAuthMiddleware = require('../middleware/driverAuthMiddleware');
const securityHeaders = require('../middleware/securityHeaders');
const {
  limitPublicBookingRate,
  limitPublicLookupRate,
  _resetAllLimits
} = require('../middleware/rateLimiter');
const {
  validateBookingCreate,
  validateBookingLookup,
  validateFareQuote,
  validateCoordinates,
  validateAdminAuth,
  validateDriverLogin
} = require('../middleware/validationMiddleware');
const { maskPhoneNumber, sanitizeBookingForPublic } = require('../utils/privacyUtils');

const Route = require('../models/Route');
const Bus = require('../models/Bus');
const Booking = require('../models/Booking');
const bookingController = require('../controllers/bookingController');

describe('WP9: Security and Reliability (Rate Limits, Input Validation, Headers, JWT Expiry, Masking)', () => {
  let testRoute;
  let testBus;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
      await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking');
    }

    // Set up test route & bus
    testRoute = await Route.findOne({ name: 'WP9 Security Test Route' });
    if (!testRoute) {
      testRoute = new Route({
        name: 'WP9 Security Test Route',
        displayName: 'Route 99 (Security Corridor)',
        startPoint: 'City Bus Stand',
        endPoint: 'Mysore Palace',
        totalLengthMeters: 5000,
        stops: [
          { name: 'City Bus Stand', latitude: 12.3086, longitude: 76.6531 },
          { name: 'KR Circle', latitude: 12.3070, longitude: 76.6520 },
          { name: 'Mysore Palace', latitude: 12.3051, longitude: 76.6551 }
        ]
      });
      await testRoute.save();
    }

    testBus = await Bus.findOne({ busNumber: 'KA-09-WP9-SEC' });
    if (!testBus) {
      testBus = new Bus({
        busNumber: 'KA-09-WP9-SEC',
        assignedRoute: testRoute._id,
        capacity: 40,
        status: 'active'
      });
      await testBus.save();
    }

    await Booking.deleteMany({ route: testRoute._id });
    _resetAllLimits();
  });

  after(async () => {
    if (testRoute) await Route.deleteOne({ _id: testRoute._id });
    if (testBus) await Bus.deleteOne({ _id: testBus._id });
    await Booking.deleteMany({ passengerName: /WP9/ });
    _resetAllLimits();
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  // --- 1. Rate Limiting Tests ---
  test('1. Rate Limiting: Public Booking creation is capped at 10 requests/min and returns 429', () => {
    _resetAllLimits();
    const req = { ip: '192.168.1.100' };
    const headers = {};
    const res = {
      setHeader: (k, v) => { headers[k] = v; },
      status: (code) => {
        res.statusCode = code;
        return res;
      },
      json: (data) => {
        res.body = data;
        return res;
      }
    };

    let allowedCount = 0;
    let blocked = false;

    // Send 12 requests
    for (let i = 0; i < 12; i++) {
      let nextCalled = false;
      limitPublicBookingRate(req, res, () => { nextCalled = true; });
      if (nextCalled) allowedCount++;
      else if (res.statusCode === 429) {
        blocked = true;
        break;
      }
    }

    assert.strictEqual(allowedCount, 10, 'Must allow exactly 10 booking requests per window');
    assert.strictEqual(blocked, true, '11th request must trigger 429 Too Many Requests');
    assert.ok(headers['Retry-After'] > 0, 'Must provide Retry-After header');
    assert.strictEqual(headers['X-RateLimit-Limit'], 10, 'Must report rate limit ceiling in headers');
  });

  test('2. Rate Limiting: Public Lookup queries are capped at 60 requests/min and return 429', () => {
    _resetAllLimits();
    const req = { ip: '192.168.1.101' };
    const headers = {};
    const res = {
      setHeader: (k, v) => { headers[k] = v; },
      status: (code) => {
        res.statusCode = code;
        return res;
      },
      json: (data) => {
        res.body = data;
        return res;
      }
    };

    let allowedCount = 0;
    let blocked = false;

    for (let i = 0; i < 65; i++) {
      let nextCalled = false;
      limitPublicLookupRate(req, res, () => { nextCalled = true; });
      if (nextCalled) allowedCount++;
      else if (res.statusCode === 429) {
        blocked = true;
        break;
      }
    }

    assert.strictEqual(allowedCount, 60, 'Must allow exactly 60 lookup queries per minute');
    assert.strictEqual(blocked, true, '61st request must trigger 429');
    assert.ok(headers['Retry-After'] > 0, 'Must provide Retry-After header');
  });

  // --- 2. Input Validation Tests ---
  test('3. Input Validation: Booking creation rejects short name, invalid phone, identical stops, and seat overflow', () => {
    const runValidation = (body) => {
      let nextCalled = false;
      let statusCode = null;
      let responseBody = null;

      const req = { body };
      const res = {
        status: (code) => {
          statusCode = code;
          return {
            json: (data) => { responseBody = data; }
          };
        }
      };

      validateBookingCreate(req, res, () => { nextCalled = true; });
      return { nextCalled, statusCode, responseBody };
    };

    // Short passenger name
    const r1 = runValidation({
      passengerName: 'A',
      phoneNumber: '9845012345',
      route: testRoute._id.toString(),
      boardingStop: 'City Bus Stand',
      destinationStop: 'Mysore Palace',
      seats: 1
    });
    assert.strictEqual(r1.nextCalled, false);
    assert.strictEqual(r1.statusCode, 400);
    assert.match(r1.responseBody.message, /Passenger name/i);

    // Invalid phone number
    const r2 = runValidation({
      passengerName: 'WP9 Commuter',
      phoneNumber: '12345',
      route: testRoute._id.toString(),
      boardingStop: 'City Bus Stand',
      destinationStop: 'Mysore Palace',
      seats: 1
    });
    assert.strictEqual(r2.nextCalled, false);
    assert.strictEqual(r2.statusCode, 400);
    assert.match(r2.responseBody.message, /phone number/i);

    // Identical boarding and destination stops
    const r3 = runValidation({
      passengerName: 'WP9 Commuter',
      phoneNumber: '9845012345',
      route: testRoute._id.toString(),
      boardingStop: 'City Bus Stand',
      destinationStop: 'City Bus Stand',
      seats: 1
    });
    assert.strictEqual(r3.nextCalled, false);
    assert.strictEqual(r3.statusCode, 400);
    assert.match(r3.responseBody.message, /same location/i);

    // Seats exceeding maximum limit (> 6)
    const r4 = runValidation({
      passengerName: 'WP9 Commuter',
      phoneNumber: '9845012345',
      route: testRoute._id.toString(),
      boardingStop: 'City Bus Stand',
      destinationStop: 'Mysore Palace',
      seats: 25
    });
    assert.strictEqual(r4.nextCalled, false);
    assert.strictEqual(r4.statusCode, 400);
    assert.match(r4.responseBody.message, /Seats must be an integer between 1 and 6/i);

    // Valid booking passes validation
    const rValid = runValidation({
      passengerName: 'WP9 Commuter',
      phoneNumber: '9845012345',
      route: testRoute._id.toString(),
      boardingStop: 'City Bus Stand',
      destinationStop: 'Mysore Palace',
      seats: 2
    });
    assert.strictEqual(rValid.nextCalled, true, 'Valid booking payload must pass validation');
  });

  test('4. Input Validation: GPS Coordinates validation rejects invalid and out-of-range latitude/longitude', () => {
    const runCoordCheck = (query) => {
      let nextCalled = false;
      let statusCode = null;
      let responseBody = null;

      const req = { method: 'GET', query };
      const res = {
        status: (code) => {
          statusCode = code;
          return { json: (data) => { responseBody = data; } };
        }
      };

      validateCoordinates(req, res, () => { nextCalled = true; });
      return { nextCalled, statusCode, responseBody };
    };

    // Latitude out of range (> 90)
    const r1 = runCoordCheck({ latitude: '120.5', longitude: '76.65' });
    assert.strictEqual(r1.nextCalled, false);
    assert.strictEqual(r1.statusCode, 400);

    // Non-numeric latitude
    const r2 = runCoordCheck({ latitude: 'not-a-number', longitude: '76.65' });
    assert.strictEqual(r2.nextCalled, false);
    assert.strictEqual(r2.statusCode, 400);

    // Valid Mysuru coordinates pass
    const rValid = runCoordCheck({ latitude: '12.3086', longitude: '76.6531' });
    assert.strictEqual(rValid.nextCalled, true);
  });

  test('5. Input Validation: Admin and Driver authentication input bounds', () => {
    // Admin with short password
    let nextCalled = false;
    let statusCode = null;
    validateAdminAuth({ body: { username: 'admin@mysore.gov', password: '123' } }, {
      status: (code) => {
        statusCode = code;
        return { json: () => {} };
      }
    }, () => { nextCalled = true; });
    assert.strictEqual(nextCalled, false);
    assert.strictEqual(statusCode, 400);

    // Driver login with missing access code
    nextCalled = false;
    statusCode = null;
    validateDriverLogin({ body: { busIdentifier: 'KA-09-F-1234', accessCode: '' } }, {
      status: (code) => {
        statusCode = code;
        return { json: () => {} };
      }
    }, () => { nextCalled = true; });
    assert.strictEqual(nextCalled, false);
    assert.strictEqual(statusCode, 400);
  });

  // --- 3. Secure Headers & CORS Tests ---
  test('6. Secure Headers: Security middleware sets OWASP headers and restricts cross-origin access', () => {
    const headers = {};
    const res = {
      setHeader: (k, v) => { headers[k] = v; }
    };

    let nextCalled = false;
    securityHeaders({}, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, true);
    assert.strictEqual(headers['X-Content-Type-Options'], 'nosniff', 'Must set nosniff to prevent MIME sniffing');
    assert.strictEqual(headers['X-Frame-Options'], 'DENY', 'Must set DENY to prevent clickjacking');
    assert.strictEqual(headers['Referrer-Policy'], 'strict-origin-when-cross-origin');
    assert.ok(headers['Strict-Transport-Security'].includes('max-age=31536000'), 'Must set HSTS');
    assert.ok(headers['Permissions-Policy'].includes('geolocation'), 'Must declare Permissions-Policy');
    assert.ok(Array.isArray(ALLOWED_ORIGINS) && ALLOWED_ORIGINS.length > 0, 'Must have defined allowed origins list');
  });

  // --- 4. JWT Expiry Tests ---
  test('7. JWT Expiry: Expired tokens are rejected with 401 status and code TOKEN_EXPIRED', async () => {
    // Generate an intentionally expired token (-10 seconds)
    const expiredToken = jwt.sign(
      { id: 'mock-admin-id', role: 'admin' },
      JWT_SECRET,
      { expiresIn: '-10s' }
    );

    let statusCode = null;
    let responseBody = null;
    const req = {
      header: (name) => (name.toLowerCase() === 'authorization' ? `Bearer ${expiredToken}` : null)
    };
    const res = {
      status: (code) => {
        statusCode = code;
        return {
          json: (data) => { responseBody = data; }
        };
      }
    };

    let nextCalled = false;
    authMiddleware(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false, 'Expired token must not call next()');
    assert.strictEqual(statusCode, 401, 'Expired token must return HTTP 401');
    assert.strictEqual(responseBody.code, 'TOKEN_EXPIRED', 'Must return machine-readable TOKEN_EXPIRED code');
    assert.match(responseBody.message, /expired/i);
  });

  test('8. JWT Expiry: Driver authentication middleware rejects expired tokens', async () => {
    const expiredDriverToken = jwt.sign(
      { busId: testBus._id.toString(), busNumber: testBus.busNumber, type: 'driver-session' },
      JWT_SECRET,
      { expiresIn: '-5s' }
    );

    let statusCode = null;
    let responseBody = null;
    const req = {
      header: (name) => (name.toLowerCase() === 'authorization' ? `Bearer ${expiredDriverToken}` : null)
    };
    const res = {
      status: (code) => {
        statusCode = code;
        return {
          json: (data) => { responseBody = data; }
        };
      }
    };

    let nextCalled = false;
    await driverAuthMiddleware(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false);
    assert.strictEqual(statusCode, 401);
    assert.strictEqual(responseBody.code, 'TOKEN_EXPIRED');
  });

  // --- 5. Secrets Management Tests ---
  test('9. Secrets Management: Centralized env module enforces JWT_SECRET presence and token expiries', () => {
    assert.ok(JWT_SECRET && JWT_SECRET.length >= 16, 'JWT_SECRET must be defined with sufficient cryptographic strength');
    assert.strictEqual(JWT_ADMIN_EXPIRY, '1d', 'Admin token expiry configured to 1 day');
    assert.strictEqual(JWT_DRIVER_EXPIRY, '12h', 'Driver token expiry configured to 12 hours');
  });

  // --- 6. Phone Number Masking Tests ---
  test('10. Privacy & Masking: Phone numbers are masked in utility and public booking responses', async () => {
    // Utility unit checks
    assert.strictEqual(maskPhoneNumber('9845012345'), '******2345');
    assert.strictEqual(maskPhoneNumber('+919845012345'), '*********2345');
    assert.strictEqual(maskPhoneNumber('123'), '****');

    // Create a public booking
    const reqCreate = {
      body: {
        passengerName: 'WP9 Commuter',
        phoneNumber: '9845099999',
        route: testRoute._id.toString(),
        boardingStop: 'City Bus Stand',
        destinationStop: 'Mysore Palace',
        seats: 1
      }
    };

    let createdBookingResponse = null;
    const resCreate = {
      status: () => ({
        json: (data) => { createdBookingResponse = data; }
      })
    };

    await bookingController.createBooking(reqCreate, resCreate);

    assert.ok(createdBookingResponse && createdBookingResponse.booking, 'Booking must be created');
    assert.strictEqual(
      createdBookingResponse.booking.phoneNumber,
      '******9999',
      'Public response must hide full phone number and show only masked representation'
    );

    // Lookup public booking
    let lookupResponse = null;
    const reqLookup = {
      query: { referenceCode: createdBookingResponse.referenceCode }
    };
    const resLookup = {
      status: () => ({
        json: (data) => { lookupResponse = data; }
      })
    };

    await bookingController.getBooking(reqLookup, resLookup);

    assert.ok(lookupResponse, 'Lookup response returned');
    assert.strictEqual(
      lookupResponse.phoneNumber,
      '******9999',
      'Public lookup endpoint must hide full phone number'
    );

    // Cancel public booking using masked or original phone
    let cancelResponse = null;
    const reqCancel = {
      body: {
        referenceCode: createdBookingResponse.referenceCode,
        phoneNumber: '******9999'
      }
    };
    const resCancel = {
      status: () => ({
        json: (data) => { cancelResponse = data; }
      })
    };

    await bookingController.cancelBookingPublic(reqCancel, resCancel);
    assert.ok(cancelResponse && cancelResponse.booking, 'Cancellation must succeed with verified reference & phone');
    assert.strictEqual(cancelResponse.booking.status, 'cancelled');
    assert.strictEqual(cancelResponse.booking.phoneNumber, '******9999');
  });
});
