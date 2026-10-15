const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Route = require('../models/Route');
const Bus = require('../models/Bus');
const Booking = require('../models/Booking');
const bookingController = require('../controllers/bookingController');
const { calculateFareForDistance, getSeatAvailability } = require('../utils/fareCalculator');

describe('WP6: Ticket Validation, Fares by Distance & Capacity', () => {
  let testRoute;
  let testBus;

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking');
    }

    // Create or find a test route with stops
    testRoute = await Route.findOne({ name: 'WP6 Test Route' });
    if (!testRoute) {
      testRoute = new Route({
        name: 'WP6 Test Route',
        startPoint: 'City Bus Stand',
        endPoint: 'Infosys Campus',
        totalLengthMeters: 16000,
        stops: [
          { name: 'City Bus Stand', latitude: 12.308, longitude: 76.653 },
          { name: 'Suburban Bus Stand', latitude: 12.315, longitude: 76.658 },
          { name: 'Vontikoppal', latitude: 12.325, longitude: 76.645 },
          { name: 'Hebbal Industrial Area', latitude: 12.365, longitude: 76.610 },
          { name: 'Infosys Campus', latitude: 12.375, longitude: 76.595 }
        ]
      });
      await testRoute.save();
    }

    // Create or find a test bus with capacity
    testBus = await Bus.findOne({ busNumber: 'KA-09-WP6-TEST' });
    if (!testBus) {
      testBus = new Bus({
        busNumber: 'KA-09-WP6-TEST',
        assignedRoute: testRoute._id,
        capacity: 40,
        status: 'active'
      });
      await testBus.save();
    }

    // Clean any prior WP6 test bookings
    await Booking.deleteMany({ route: testRoute._id });
  });

  after(async () => {
    if (testRoute) {
      await Booking.deleteMany({ route: testRoute._id });
      await Bus.deleteMany({ busNumber: 'KA-09-WP6-TEST' });
      await Route.deleteOne({ _id: testRoute._id });
    }
    await mongoose.disconnect();
  });

  test('1. Fare calculation by distance between stops', () => {
    // Stage 1 (<= 2 km): Base Fare ₹10
    const shortTrip = calculateFareForDistance(1.5, 1);
    assert.strictEqual(shortTrip.farePerSeat, 10);
    assert.strictEqual(shortTrip.totalFare, 10);

    // Medium trip (7 km): 10 + (5 * 2) = 20, rounded to 20
    const medTrip = calculateFareForDistance(7.0, 1);
    assert.strictEqual(medTrip.farePerSeat, 20);
    assert.strictEqual(medTrip.totalFare, 20);

    // Long trip (16 km): 10 + (14 * 2) = 38, rounded to 40
    const longTrip = calculateFareForDistance(16.0, 3);
    assert.strictEqual(longTrip.farePerSeat, 40);
    assert.strictEqual(longTrip.totalFare, 120, '3 seats @ ₹40 each must equal ₹120');
  });

  test('2. Seat availability against bus capacity', async () => {
    const availability = await getSeatAvailability(testRoute._id, testBus._id);
    assert.strictEqual(availability.totalCapacity, 40);
    assert.strictEqual(availability.bookedSeats, 0);
    assert.strictEqual(availability.availableSeats, 40);
    assert.strictEqual(availability.isFull, false);
  });

  test('3. Ticket Booking with QR Code, Distance Fare & Mock Payment', async () => {
    let capturedStatus = null;
    let capturedJson = null;

    const fakeReq = {
      body: {
        passengerName: 'Prajwal Gowda',
        phoneNumber: '9876543210',
        route: testRoute._id,
        boardingStop: 'City Bus Stand',
        destinationStop: 'Infosys Campus',
        seats: 2,
        paymentMethod: 'mock_test_upi'
      }
    };

    const fakeRes = {
      status: (code) => {
        capturedStatus = code;
        return { json: (data) => { capturedJson = data; } };
      }
    };

    await bookingController.createBooking(fakeReq, fakeRes);

    assert.strictEqual(capturedStatus, 201, 'Booking should return 201 Created');
    assert.ok(capturedJson.referenceCode, 'Must generate unique reference code');
    assert.strictEqual(capturedJson.booking.seats, 2);
    assert.ok(capturedJson.booking.totalFare > 0, 'Total fare must be calculated');

    // QR Code Check
    assert.ok(capturedJson.booking.qrCodeDataUrl, 'Must generate QR Code Data URL');
    assert.ok(capturedJson.booking.qrCodeDataUrl.startsWith('data:image/png;base64,'), 'QR Code must be PNG base64');
    assert.ok(capturedJson.booking.qrCodeData.includes(capturedJson.referenceCode), 'QR data must encode reference code');

    // Mock Payment Check
    assert.strictEqual(capturedJson.booking.isMockPayment, true);
    assert.strictEqual(capturedJson.booking.paymentStatus, 'paid');
    assert.ok(capturedJson.booking.paymentDetails.disclaimer.includes('TEST'));
  });

  test('4. Bus Capacity Overflow Rejection', async () => {
    let capturedStatus = null;
    let capturedJson = null;

    // Bus capacity is 40. We already booked 2 seats. Remaining = 38.
    // Attempting to book 39 seats should be rejected.
    const overflowReq = {
      body: {
        passengerName: 'Large Group',
        phoneNumber: '9998887776',
        route: testRoute._id,
        boardingStop: 'City Bus Stand',
        destinationStop: 'Infosys Campus',
        seats: 39
      }
    };

    const fakeRes = {
      status: (code) => {
        capturedStatus = code;
        return { json: (data) => { capturedJson = data; } };
      }
    };

    await bookingController.createBooking(overflowReq, fakeRes);

    assert.strictEqual(capturedStatus, 400);
    assert.ok(capturedJson.error.includes('Insufficient seats'), 'Must reject when seats exceed capacity');
    assert.strictEqual(capturedJson.availableSeats, 38);
    assert.strictEqual(capturedJson.totalCapacity, 40);
  });

  test('5. Mock Payment Failure Simulation', async () => {
    let capturedStatus = null;
    let capturedJson = null;

    const failReq = {
      body: {
        passengerName: 'Test Failure',
        phoneNumber: '9888877771',
        route: testRoute._id,
        boardingStop: 'City Bus Stand',
        destinationStop: 'Vontikoppal',
        seats: 1,
        simulateFailure: true
      }
    };

    const fakeRes = {
      status: (code) => {
        capturedStatus = code;
        return { json: (data) => { capturedJson = data; } };
      }
    };

    await bookingController.createBooking(failReq, fakeRes);

    assert.strictEqual(capturedStatus, 402);
    assert.ok(capturedJson.error.includes('Mock Payment Failed'));
  });

  test('6. Ticket Validation Page: Success for Valid Unused Ticket', async () => {
    // Find the active booking created in test 3
    const booking = await Booking.findOne({ route: testRoute._id, status: 'booked' });
    assert.ok(booking, 'Must have an active booking');

    let capturedStatus = null;
    let capturedJson = null;

    const validateReq = {
      body: {
        code: booking.referenceCode,
        validatorName: 'Conductor Kumar'
      }
    };

    const fakeRes = {
      status: (code) => {
        capturedStatus = code;
        return { json: (data) => { capturedJson = data; } };
      }
    };

    await bookingController.validateTicket(validateReq, fakeRes);

    assert.strictEqual(capturedStatus, 200);
    assert.strictEqual(capturedJson.valid, true);
    assert.strictEqual(capturedJson.booking.status, 'used', 'Status must be marked as used');
    assert.ok(capturedJson.booking.usedAt, 'Must set usedAt timestamp');
    assert.strictEqual(capturedJson.booking.validatedBy, 'Conductor Kumar');
  });

  test('7. Ticket Validation Page: Reused Ticket Rejection', async () => {
    // Try to validate the exact same used booking again!
    const usedBooking = await Booking.findOne({ route: testRoute._id, status: 'used' });
    assert.ok(usedBooking, 'Must find the used booking');

    let capturedStatus = null;
    let capturedJson = null;

    const reuseReq = {
      body: {
        code: usedBooking.referenceCode,
        validatorName: 'Conductor Kumar'
      }
    };

    const fakeRes = {
      status: (code) => {
        capturedStatus = code;
        return { json: (data) => { capturedJson = data; } };
      }
    };

    await bookingController.validateTicket(reuseReq, fakeRes);

    assert.strictEqual(capturedStatus, 400);
    assert.strictEqual(capturedJson.valid, false);
    assert.strictEqual(capturedJson.reason, 'REUSED', 'Must flag reason as REUSED');
    assert.ok(capturedJson.message.includes('ALREADY BEEN USED'), 'Must explicitly reject reused ticket');
  });

  test('8. Ticket Validation Page: Cancelled Ticket Rejection', async () => {
    // Create a new booking then cancel it
    const cancelMe = new Booking({
      passengerName: 'Cancel User',
      phoneNumber: '9111122223',
      route: testRoute._id,
      boardingStop: 'City Bus Stand',
      destinationStop: 'Vontikoppal',
      seats: 1,
      referenceCode: 'CNCL01',
      status: 'cancelled'
    });
    await cancelMe.save();

    let capturedStatus = null;
    let capturedJson = null;

    const cancelValidateReq = {
      body: {
        code: 'CNCL01',
        validatorName: 'Conductor Kumar'
      }
    };

    const fakeRes = {
      status: (code) => {
        capturedStatus = code;
        return { json: (data) => { capturedJson = data; } };
      }
    };

    await bookingController.validateTicket(cancelValidateReq, fakeRes);

    assert.strictEqual(capturedStatus, 400);
    assert.strictEqual(capturedJson.valid, false);
    assert.strictEqual(capturedJson.reason, 'CANCELLED', 'Must flag reason as CANCELLED');
    assert.ok(capturedJson.message.includes('CANCELLED'), 'Must reject cancelled ticket');
  });

  test('9. Prevent Cancelling an Already Used Ticket', async () => {
    const usedBooking = await Booking.findOne({ route: testRoute._id, status: 'used' });
    assert.ok(usedBooking);

    let capturedStatus = null;
    let capturedJson = null;

    const cancelReq = {
      body: {
        referenceCode: usedBooking.referenceCode,
        phoneNumber: usedBooking.phoneNumber
      }
    };

    const fakeRes = {
      status: (code) => {
        capturedStatus = code;
        return { json: (data) => { capturedJson = data; } };
      }
    };

    await bookingController.cancelBookingPublic(cancelReq, fakeRes);

    assert.strictEqual(capturedStatus, 400);
    assert.ok(capturedJson.message.includes('already been validated and used'));
  });
});
