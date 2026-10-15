/**
 * Security Headers Middleware (WP9 Security & Reliability)
 * Sets essential HTTP response security headers according to OWASP guidelines:
 * - X-Content-Type-Options: nosniff
 * - X-Frame-Options: DENY
 * - X-XSS-Protection: 1; mode=block
 * - Referrer-Policy: strict-origin-when-cross-origin
 * - Strict-Transport-Security: max-age=31536000; includeSubDomains
 * - Permissions-Policy: camera=(self), geolocation=(self)
 */
module.exports = function securityHeaders(req, res, next) {
  // Prevent browser MIME-sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Prevent framing & clickjacking
  res.setHeader('X-Frame-Options', 'DENY');

  // Legacy XSS protection filter for older browsers
  res.setHeader('X-XSS-Protection', '1; mode=block');

  // Restrict referrer leakage
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // HTTP Strict Transport Security
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

  // Restrict device permissions
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');

  next();
};
