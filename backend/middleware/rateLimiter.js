// In-memory rate limiting and lockout state
const loginAttempts = new Map();
const locationRequestHistory = new Map();
const bookingRequestHistory = new Map();
const lookupRequestHistory = new Map();

// Clean up stale memory every 10 minutes
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, record] of loginAttempts.entries()) {
    if (record.lockoutUntil && record.lockoutUntil < now) {
      loginAttempts.delete(key);
    } else if (now - record.firstAttempt > 15 * 60 * 1000) {
      loginAttempts.delete(key);
    }
  }

  for (const [busId, timestamps] of locationRequestHistory.entries()) {
    const valid = timestamps.filter(t => now - t < 30 * 1000);
    if (valid.length === 0) {
      locationRequestHistory.delete(busId);
    } else {
      locationRequestHistory.set(busId, valid);
    }
  }

  for (const [ip, timestamps] of bookingRequestHistory.entries()) {
    const valid = timestamps.filter(t => now - t < 60 * 1000);
    if (valid.length === 0) bookingRequestHistory.delete(ip);
    else bookingRequestHistory.set(ip, valid);
  }

  for (const [ip, timestamps] of lookupRequestHistory.entries()) {
    const valid = timestamps.filter(t => now - t < 60 * 1000);
    if (valid.length === 0) lookupRequestHistory.delete(ip);
    else lookupRequestHistory.set(ip, valid);
  }
}, 10 * 60 * 1000);

if (cleanupTimer && cleanupTimer.unref) {
  cleanupTimer.unref();
}

/**
 * Driver session login lockout middleware:
 * Locks out an IP/Identifier after 5 failed attempts for 15 minutes.
 */
exports.checkDriverLoginLockout = (req, res, next) => {
  const ip = req.ip || req.connection?.remoteAddress || 'unknown';
  const busIdentifier = (req.body.busIdentifier || req.body.busNumber || req.body.busId || '').toString().toLowerCase().trim();
  const key = `${ip}:${busIdentifier}`;

  const record = loginAttempts.get(key);
  const now = Date.now();

  if (record && record.lockoutUntil && record.lockoutUntil > now) {
    const remainingSeconds = Math.ceil((record.lockoutUntil - now) / 1000);
    console.warn(`[Driver Auth Lockout] Key ${key} blocked. Remaining lockout: ${remainingSeconds}s`);
    return res.status(429).json({
      message: `Too many failed attempts. Access temporarily locked. Please try again in ${remainingSeconds} seconds.`
    });
  }

  req.lockoutKey = key;
  next();
};

exports.recordLoginFailure = (key) => {
  if (!key) return;
  const now = Date.now();
  const record = loginAttempts.get(key) || { count: 0, firstAttempt: now, lockoutUntil: 0 };
  
  record.count += 1;
  if (record.count >= 5) {
    record.lockoutUntil = now + (15 * 60 * 1000); // 15 mins
    console.warn(`[Driver Auth Lockout Triggered] Key ${key} locked out until ${new Date(record.lockoutUntil).toISOString()}`);
  }

  loginAttempts.set(key, record);
};

exports.resetLoginFailures = (key) => {
  if (!key) return;
  loginAttempts.delete(key);
};

/**
 * Location ingestion rate limiter:
 * Allows at most 5 requests per 10 seconds (average >= 2 seconds per ping).
 */
exports.limitLocationPingRate = (req, res, next) => {
  const busId = req.bus ? req.bus._id.toString() : (req.ip || 'unknown');
  const now = Date.now();
  const windowMs = 10 * 1000;
  const maxRequestsInWindow = 5;

  let timestamps = locationRequestHistory.get(busId) || [];
  timestamps = timestamps.filter(t => now - t < windowMs);

  if (timestamps.length >= maxRequestsInWindow) {
    console.warn(`[Location Ingestion Rate Limited] Bus ${req.bus ? req.bus.busNumber : busId} exceeded average rate limit`);
    return res.status(429).json({
      message: 'Rate limit exceeded: Location pings cannot be sent faster than every 2 seconds on average'
    });
  }

  timestamps.push(now);
  locationRequestHistory.set(busId, timestamps);
  next();
};

/**
 * Public Booking Rate Limiter:
 * Stops ticket spamming by restricting booking creations to 10 requests per minute per IP.
 */
exports.limitPublicBookingRate = (req, res, next) => {
  const ip = req.ip || req.connection?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute window
  const maxRequests = 10; // 10 bookings per minute max

  let timestamps = bookingRequestHistory.get(ip) || [];
  timestamps = timestamps.filter(t => now - t < windowMs);

  const remaining = Math.max(0, maxRequests - timestamps.length);
  res.setHeader('X-RateLimit-Limit', maxRequests);
  res.setHeader('X-RateLimit-Remaining', remaining);

  if (timestamps.length >= maxRequests) {
    const oldestTimestamp = timestamps[0];
    const retryAfterSec = Math.ceil((windowMs - (now - oldestTimestamp)) / 1000);
    res.setHeader('Retry-After', retryAfterSec);
    console.warn(`[Public Booking Rate Limit] IP ${ip} exceeded booking limit (${maxRequests}/min). Retry in ${retryAfterSec}s`);
    return res.status(429).json({
      message: 'Too many booking attempts. Please wait a moment before booking another ticket.',
      retryAfter: retryAfterSec
    });
  }

  timestamps.push(now);
  bookingRequestHistory.set(ip, timestamps);
  next();
};

/**
 * Public Lookup Rate Limiter:
 * Stops automated scraping / lookup spam on ticket queries, stop search, and nearest stops.
 * Restricts to 60 requests per minute per IP.
 */
exports.limitPublicLookupRate = (req, res, next) => {
  const ip = req.ip || req.connection?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute window
  const maxRequests = 60; // 60 lookups per minute max

  let timestamps = lookupRequestHistory.get(ip) || [];
  timestamps = timestamps.filter(t => now - t < windowMs);

  const remaining = Math.max(0, maxRequests - timestamps.length);
  res.setHeader('X-RateLimit-Limit', maxRequests);
  res.setHeader('X-RateLimit-Remaining', remaining);

  if (timestamps.length >= maxRequests) {
    const oldestTimestamp = timestamps[0];
    const retryAfterSec = Math.ceil((windowMs - (now - oldestTimestamp)) / 1000);
    res.setHeader('Retry-After', retryAfterSec);
    console.warn(`[Public Lookup Rate Limit] IP ${ip} exceeded lookup rate limit (${maxRequests}/min)`);
    return res.status(429).json({
      message: 'Too many lookup requests. Please slow down.',
      retryAfter: retryAfterSec
    });
  }

  timestamps.push(now);
  lookupRequestHistory.set(ip, timestamps);
  next();
};

/**
 * Helper for testing to reset rate limit stores
 */
exports._resetAllLimits = () => {
  loginAttempts.clear();
  locationRequestHistory.clear();
  bookingRequestHistory.clear();
  lookupRequestHistory.clear();
};
