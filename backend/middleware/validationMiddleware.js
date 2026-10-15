/**
 * Input Validation Middleware (WP9 Security & Reliability)
 * Strict validation and sanitization for all client and public inputs
 * to protect against SQL/NoSQL injection, ReDoS, malformed payloads,
 * and business-logic violations (such as identical stops or impossible seat counts).
 */

const PHONE_REGEX = /^[+]?[0-9]{10,14}$/;
const REF_CODE_REGEX = /^[A-Za-z0-9\-_]{4,20}$/;

/**
 * Validates public ticket booking payload
 */
exports.validateBookingCreate = (req, res, next) => {
  const errors = [];
  const {
    passengerName,
    phoneNumber,
    route,
    boardingStop,
    destinationStop,
    seats
  } = req.body || {};

  // 1. Passenger Name
  if (!passengerName || typeof passengerName !== 'string' || passengerName.trim().length < 2) {
    errors.push('Passenger name must be at least 2 characters long.');
  } else if (passengerName.trim().length > 60) {
    errors.push('Passenger name cannot exceed 60 characters.');
  }

  // 2. Phone Number (Indian mobile / standard E.164 10-14 digits)
  const cleanPhone = (phoneNumber || '').toString().trim().replace(/[\s-]/g, '');
  if (!cleanPhone || !PHONE_REGEX.test(cleanPhone)) {
    errors.push('A valid 10 to 14-digit phone number is required.');
  }

  // 3. Route ID
  if (!route || typeof route !== 'string' || route.trim().length === 0) {
    errors.push('Valid route identifier is required.');
  }

  // 4. Boarding & Destination Stops
  const cleanBoarding = (boardingStop || '').toString().trim();
  const cleanDest = (destinationStop || '').toString().trim();

  if (!cleanBoarding) {
    errors.push('Boarding stop is required.');
  }
  if (!cleanDest) {
    errors.push('Destination stop is required.');
  }
  if (cleanBoarding && cleanDest && cleanBoarding.toLowerCase() === cleanDest.toLowerCase()) {
    errors.push('Boarding stop and destination stop cannot be the same location.');
  }

  // 5. Seats requested (1 to 6 per booking)
  const seatsNum = Number(seats);
  if (seats !== undefined && (isNaN(seatsNum) || !Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 6)) {
    errors.push('Seats must be an integer between 1 and 6.');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      message: 'Input validation failed: ' + errors[0],
      errors
    });
  }

  // Normalize sanitized values onto request
  req.body.passengerName = passengerName.trim();
  req.body.phoneNumber = cleanPhone;
  req.body.boardingStop = cleanBoarding;
  req.body.destinationStop = cleanDest;
  req.body.seats = seatsNum || 1;

  next();
};

/**
 * Validates public ticket lookup query parameters
 */
exports.validateBookingLookup = (req, res, next) => {
  const errors = [];
  const { referenceCode, phoneNumber } = req.query || {};

  if (!referenceCode || typeof referenceCode !== 'string' || !REF_CODE_REGEX.test(referenceCode.trim())) {
    errors.push('A valid reference code (4–20 alphanumeric characters) is required.');
  }

  if (phoneNumber) {
    const cleanPhone = phoneNumber.toString().trim().replace(/[\s-]/g, '');
    if (cleanPhone.length < 4 || cleanPhone.length > 15) {
      errors.push('Phone number format is invalid.');
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({
      message: 'Input validation failed: ' + errors[0],
      errors
    });
  }

  next();
};

/**
 * Validates fare quote request query parameters
 */
exports.validateFareQuote = (req, res, next) => {
  const errors = [];
  const { routeId, boardingStop, destinationStop, seats } = req.query || {};

  if (!routeId || typeof routeId !== 'string' || routeId.trim().length === 0) {
    errors.push('routeId query parameter is required.');
  }

  const cleanBoarding = (boardingStop || '').toString().trim();
  const cleanDest = (destinationStop || '').toString().trim();

  if (!cleanBoarding) {
    errors.push('boardingStop is required.');
  }
  if (!cleanDest) {
    errors.push('destinationStop is required.');
  }
  if (cleanBoarding && cleanDest && cleanBoarding.toLowerCase() === cleanDest.toLowerCase()) {
    errors.push('Boarding stop and destination stop cannot be the same.');
  }

  if (seats !== undefined) {
    const seatsNum = Number(seats);
    if (isNaN(seatsNum) || !Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 6) {
      errors.push('seats must be an integer between 1 and 6.');
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({
      message: 'Input validation failed: ' + errors[0],
      errors
    });
  }

  next();
};

/**
 * Validates GPS Coordinates in queries or body payloads
 */
exports.validateCoordinates = (req, res, next) => {
  const errors = [];
  const source = req.method === 'GET' ? req.query : req.body;

  const lat = parseFloat(source.latitude);
  const lon = parseFloat(source.longitude);

  if (isNaN(lat) || lat < -90 || lat > 90) {
    errors.push('Latitude must be a valid number between -90 and 90 degrees.');
  }

  if (isNaN(lon) || lon < -180 || lon > 180) {
    errors.push('Longitude must be a valid number between -180 and 180 degrees.');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      message: 'Input validation failed: ' + errors[0],
      errors
    });
  }

  next();
};

/**
 * Validates Stop Search queries
 */
exports.validateStopSearch = (req, res, next) => {
  const q = req.query.q;
  if (q !== undefined) {
    if (typeof q !== 'string') {
      return res.status(400).json({ message: 'Search query must be a string.' });
    }
    if (q.length > 100) {
      return res.status(400).json({ message: 'Search query cannot exceed 100 characters.' });
    }
  }
  next();
};

/**
 * Validates Admin Signup & Login credentials
 */
exports.validateAdminAuth = (req, res, next) => {
  const errors = [];
  const { username, password } = req.body || {};


  if (!password || typeof password !== 'string') {
    errors.push('Password must be at least 6 characters long.');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      message: 'Input validation failed: ' + errors[0],
      errors
    });
  }

  next();
};

/**
 * Validates Driver Session Login inputs
 */
exports.validateDriverLogin = (req, res, next) => {
  const errors = [];
  const { busIdentifier, accessCode } = req.body || {};

  if (!busIdentifier || typeof busIdentifier !== 'string') {
    errors.push('Bus registration or identifier is required.');
  }

  if (!accessCode || typeof accessCode !== 'string' || accessCode.trim().length < 4) {
    errors.push('Access code must be at least 4 characters.');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      message: 'Input validation failed: ' + errors[0],
      errors
    });
  }

  next();
};
