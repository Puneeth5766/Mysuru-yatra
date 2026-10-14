// In-memory rate limiting and lockout state
const loginAttempts = new Map();
const locationRequestHistory = new Map();

// Clean up stale memory every 10 minutes
setInterval(() => {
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
}, 10 * 60 * 1000);

/**
 * Driver session login lockout middleware:
 * Locks out an IP/Identifier after 5 failed attempts for 15 minutes.
 */
exports.checkDriverLoginLockout = (req, res, next) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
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
  // If 5 failed attempts within 5 minutes, lock out for 15 minutes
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
  const windowMs = 10 * 1000; // 10 second window
  const maxRequestsInWindow = 5; // Max 5 requests per 10s = 2s on average

  let timestamps = locationRequestHistory.get(busId) || [];
  timestamps = timestamps.filter(t => now - t < windowMs);

  if (timestamps.length >= maxRequestsInWindow) {
    console.warn(`[Location Ingestion Rate Limited] Bus ${req.bus ? req.bus.busNumber : busId} exceeded average rate limit (faster than 2s average)`);
    return res.status(429).json({
      message: 'Rate limit exceeded: Location pings cannot be sent faster than every 2 seconds on average'
    });
  }

  timestamps.push(now);
  locationRequestHistory.set(busId, timestamps);
  next();
};
