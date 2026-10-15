const QRCode = require('qrcode');
const Booking = require('../models/Booking');
const Route = require('../models/Route');
const Bus = require('../models/Bus');
const {
  calculateStopDistanceKm,
  calculateFareForDistance,
  getSeatAvailability
} = require('../utils/fareCalculator');
const { sanitizeBookingForPublic } = require('../utils/privacyUtils');

// Utility to generate a unique 6-character alphanumeric reference code
const generateRefCode = () => {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
};

// --- PUBLIC & PASSENGER ENDPOINTS ---

/**
 * GET /api/bookings/public/fare-quote
 * Returns distance and fare quote between boarding and destination stops
 */
exports.getFareQuote = async (req, res) => {
  try {
    const { routeId, boardingStop, destinationStop, seats = 1 } = req.query;

    if (!routeId || !boardingStop || !destinationStop) {
      return res.status(400).json({ message: 'routeId, boardingStop, and destinationStop are required.' });
    }

    const distanceKm = await calculateStopDistanceKm(routeId, boardingStop, destinationStop);
    const fareInfo = calculateFareForDistance(distanceKm, seats);

    res.status(200).json(fareInfo);
  } catch (error) {
    console.error('Error calculating fare quote:', error);
    res.status(500).json({ error: error.message });
  }
};

/**
 * GET /api/bookings/public/seat-availability
 * Returns live remaining seats against bus capacity
 */
exports.getSeatAvailabilityEndpoint = async (req, res) => {
  try {
    const { routeId, busId } = req.query;
    if (!routeId) {
      return res.status(400).json({ message: 'routeId is required.' });
    }

    const availability = await getSeatAvailability(routeId, busId);
    res.status(200).json(availability);
  } catch (error) {
    console.error('Error fetching seat availability:', error);
    res.status(500).json({ error: error.message });
  }
};

/**
 * POST /api/bookings/public
 * Creates a new booking with seat validation, distance fare, mock payment, and QR code
 */
exports.createBooking = async (req, res) => {
  try {
    const {
      passengerName,
      phoneNumber,
      route,
      boardingStop,
      destinationStop,
      seats = 1,
      paymentMethod = 'mock_test',
      simulateFailure = false
    } = req.body;

    const requestedSeats = Math.max(1, parseInt(seats, 10) || 1);

    // 1. Verify Seat Availability against Bus Capacity (Requirement 4)
    const availability = await getSeatAvailability(route);
    if (requestedSeats > availability.availableSeats) {
      return res.status(400).json({
        error: `Insufficient seats. Only ${availability.availableSeats} seat(s) available on this bus (Total Capacity: ${availability.totalCapacity}).`,
        availableSeats: availability.availableSeats,
        totalCapacity: availability.totalCapacity
      });
    }

    // 2. Calculate Fare by Distance (Requirement 3)
    const distanceKm = await calculateStopDistanceKm(route, boardingStop, destinationStop);
    const fareBreakdown = calculateFareForDistance(distanceKm, requestedSeats);

    // 3. Mock Payment Simulation (Requirement 5)
    if (simulateFailure) {
      return res.status(402).json({
        error: 'Mock Payment Failed: Simulated payment rejection for testing purposes.',
        isMockPayment: true
      });
    }

    // 4. Generate unique Reference Code & QR Code (Requirement 1)
    let referenceCode;
    let codeExists = true;
    while (codeExists) {
      referenceCode = generateRefCode();
      const existing = await Booking.findOne({ referenceCode });
      if (!existing) codeExists = false;
    }

    // Standard QR payload
    const qrPayload = JSON.stringify({
      ref: referenceCode,
      route: String(route),
      from: boardingStop,
      to: destinationStop,
      seats: requestedSeats,
      fare: fareBreakdown.totalFare,
      phone: phoneNumber.slice(-4),
      time: new Date().toISOString()
    });

    const qrCodeDataUrl = await QRCode.toDataURL(qrPayload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 256,
      color: {
        dark: '#111827',
        light: '#FFFFFF'
      }
    });

    // 5. Save Booking
    const booking = new Booking({
      passengerName,
      phoneNumber,
      route,
      bus: availability.busId,
      boardingStop,
      destinationStop,
      seats: requestedSeats,
      referenceCode,
      status: 'booked',
      distanceKm: fareBreakdown.distanceKm,
      farePerSeat: fareBreakdown.farePerSeat,
      totalFare: fareBreakdown.totalFare,
      paymentStatus: 'paid',
      paymentMethod,
      isMockPayment: true,
      paymentDetails: {
        transactionId: `MOCK_TXN_${Date.now()}`,
        simulatedAt: new Date(),
        disclaimer: 'TEST PAYMENT: Mock transaction for university demonstration (no real currency was charged).'
      },
      qrCodeData: qrPayload,
      qrCodeDataUrl
    });

    await booking.save();

    res.status(201).json({
      message: 'Booking successful',
      referenceCode,
      booking: sanitizeBookingForPublic(booking)
    });
  } catch (error) {
    console.error('Error creating booking:', error);
    res.status(400).json({ error: error.message });
  }
};

/**
 * GET /api/bookings/public/lookup
 * Looks up booking details by reference code & phone number
 */
exports.getBooking = async (req, res) => {
  try {
    const { referenceCode, phoneNumber } = req.query;
    if (!referenceCode) {
      return res.status(400).json({ message: 'Reference code is required.' });
    }

    const query = { referenceCode: referenceCode.toUpperCase() };
    if (phoneNumber) {
      query.phoneNumber = phoneNumber;
    }

    const booking = await Booking.findOne(query).populate('route', 'name displayName');
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found. Please verify details.' });
    }

    // Ensure QR code is present on older seeded bookings
    if (!booking.qrCodeDataUrl) {
      const qrPayload = JSON.stringify({
        ref: booking.referenceCode,
        from: booking.boardingStop,
        to: booking.destinationStop,
        seats: booking.seats
      });
      booking.qrCodeDataUrl = await QRCode.toDataURL(qrPayload);
      await booking.save();
    }

    res.status(200).json(sanitizeBookingForPublic(booking));
  } catch (error) {
    console.error('Error fetching booking:', error);
    res.status(500).json({ error: error.message });
  }
};

/**
 * POST /api/bookings/public/cancel
 * Public ticket cancellation
 */
exports.cancelBookingPublic = async (req, res) => {
  try {
    const { referenceCode, phoneNumber } = req.body;
    if (!referenceCode) {
      return res.status(400).json({ message: 'Reference code is required.' });
    }

    const booking = await Booking.findOne({ referenceCode: referenceCode.toUpperCase() });
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found.' });
    }

    if (phoneNumber) {
      const cleanInput = phoneNumber.trim();
      const cleanTarget = (booking.phoneNumber || '').trim();
      const matches = cleanInput === cleanTarget ||
        (cleanInput.startsWith('*') && cleanInput.slice(-4) === cleanTarget.slice(-4)) ||
        (cleanTarget.endsWith(cleanInput));
      if (!matches) {
        return res.status(401).json({ message: 'Phone number does not match booking records.' });
      }
    }

    if (booking.status === 'used') {
      return res.status(400).json({ message: 'Cannot cancel a ticket that has already been validated and used.' });
    }

    if (booking.status === 'cancelled') {
      return res.status(400).json({ message: 'Booking is already cancelled.' });
    }

    booking.status = 'cancelled';
    booking.paymentStatus = 'refunded';
    await booking.save();
    
    res.status(200).json({ message: 'Booking cancelled successfully.', booking: sanitizeBookingForPublic(booking) });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// --- WP6: VALIDATION ENGINE (CONDUCTOR / ADMIN) ---

/**
 * POST /api/bookings/validate
 * Validates a ticket from scanned QR code or manually entered reference code.
 * Marks valid ticket as 'used'. Rejects reused or cancelled tickets.
 */
exports.validateTicket = async (req, res) => {
  try {
    const { code, validatorName = 'Bus Conductor' } = req.body;

    if (!code) {
      return res.status(400).json({
        valid: false,
        reason: 'MISSING_CODE',
        message: 'Ticket code is required for validation.'
      });
    }

    // Extract reference code if payload is raw JSON from QR scan
    let extractedCode = code.trim();
    if (extractedCode.startsWith('{') && extractedCode.endsWith('}')) {
      try {
        const parsed = JSON.parse(extractedCode);
        if (parsed.ref) extractedCode = parsed.ref;
      } catch (e) {
        // Not valid JSON, keep as is
      }
    }
    extractedCode = extractedCode.toUpperCase();

    // Find booking
    const booking = await Booking.findOne({ referenceCode: extractedCode })
      .populate('route', 'name displayName');

    if (!booking) {
      return res.status(404).json({
        valid: false,
        reason: 'NOT_FOUND',
        message: `REJECTED: Ticket with code "${extractedCode}" does not exist in the system.`
      });
    }

    // Check 1: Reused Ticket Rejection
    if (booking.status === 'used') {
      booking.validationHistory.push({
        action: 'rejected_reused',
        timestamp: new Date(),
        validator: validatorName,
        note: `Attempted reuse rejected. Originally used on ${booking.usedAt ? booking.usedAt.toLocaleString() : 'earlier trip'}`
      });
      await booking.save();

      return res.status(400).json({
        valid: false,
        reason: 'REUSED',
        message: 'REJECTED: This ticket has ALREADY BEEN USED! Reused tickets are strictly prohibited.',
        usedAt: booking.usedAt,
        validatedBy: booking.validatedBy,
        booking
      });
    }

    // Check 2: Cancelled Ticket Rejection
    if (booking.status === 'cancelled') {
      booking.validationHistory.push({
        action: 'rejected_cancelled',
        timestamp: new Date(),
        validator: validatorName,
        note: 'Attempted validation of cancelled ticket rejected.'
      });
      await booking.save();

      return res.status(400).json({
        valid: false,
        reason: 'CANCELLED',
        message: 'REJECTED: This ticket was CANCELLED and is no longer valid.',
        booking
      });
    }

    // Check 3: Valid Unused Ticket -> Mark as USED
    booking.status = 'used';
    booking.usedAt = new Date();
    booking.validatedBy = validatorName;
    booking.validationHistory.push({
      action: 'validated',
      timestamp: new Date(),
      validator: validatorName,
      note: 'Ticket successfully verified and boarded.'
    });

    await booking.save();

    return res.status(200).json({
      valid: true,
      message: 'VALID: Ticket accepted! Passenger verified for boarding.',
      validatedAt: booking.usedAt,
      booking
    });
  } catch (error) {
    console.error('Error validating ticket:', error);
    res.status(500).json({ valid: false, error: error.message });
  }
};

// --- ADMIN ENDPOINTS ---

exports.getAllBookings = async (req, res) => {
  try {
    const filter = {};
    if (req.query.route) filter.route = req.query.route;
    if (req.query.status) filter.status = req.query.status;

    const bookings = await Booking.find(filter)
      .populate('route', 'name displayName')
      .populate('bus', 'busNumber')
      .sort({ createdAt: -1 });

    res.status(200).json(bookings);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getBookingStats = async (req, res) => {
  try {
    const totalBookings = await Booking.countDocuments();
    const activeBookings = await Booking.countDocuments({ status: 'booked' });
    const usedBookings = await Booking.countDocuments({ status: 'used' });
    const cancelledBookings = await Booking.countDocuments({ status: 'cancelled' });

    const activeAgg = await Booking.aggregate([
      { $match: { status: { $in: ['booked', 'used'] } } },
      { $group: { _id: null, totalSeats: { $sum: '$seats' }, totalRevenue: { $sum: '$totalFare' } } }
    ]);
    const totalSeatsBooked = activeAgg.length > 0 ? activeAgg[0].totalSeats : 0;
    const totalRevenue = activeAgg.length > 0 ? activeAgg[0].totalRevenue : 0;

    const routeBreakdown = await Booking.aggregate([
      { $match: { status: { $in: ['booked', 'used'] } } },
      { $group: { _id: '$route', count: { $sum: 1 }, seats: { $sum: '$seats' }, revenue: { $sum: '$totalFare' } } },
      { $lookup: { from: 'routes', localField: '_id', foreignField: '_id', as: 'routeInfo' } },
      { $unwind: '$routeInfo' },
      { $project: { routeName: '$routeInfo.name', count: 1, seats: 1, revenue: 1 } }
    ]);

    res.status(200).json({
      totalBookings,
      activeBookings,
      usedBookings,
      cancelledBookings,
      totalSeatsBooked,
      totalRevenue,
      routeBreakdown
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.cancelBookingAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findById(id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    
    if (booking.status === 'used') {
      return res.status(400).json({ message: 'Cannot cancel a ticket that has already been validated and used.' });
    }

    booking.status = 'cancelled';
    booking.paymentStatus = 'refunded';
    await booking.save();

    res.status(200).json({ message: 'Booking cancelled.', booking });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
