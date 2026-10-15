/**
 * Privacy Utilities for Data Protection & Redaction (WP9)
 * Masks sensitive personal identifers (PII) such as phone numbers
 * before exposing records to public clients and APIs.
 */

/**
 * Masks telephone numbers for privacy in public API responses.
 * Preserves only the last 4 digits for passenger verification.
 * Examples:
 *   '9845012345'    -> '******2345'
 *   '+919845012345' -> '*********2345'
 *   '123'           -> '****'
 */
function maskPhoneNumber(phone) {
  if (!phone || typeof phone !== 'string') return phone;
  const trimmed = phone.trim();
  if (trimmed.length <= 4) {
    return '****';
  }
  const unmaskedDigits = 4;
  const maskedLength = trimmed.length - unmaskedDigits;
  return '*'.repeat(maskedLength) + trimmed.slice(-unmaskedDigits);
}

/**
 * Sanitizes a Booking document or plain object for public API consumption.
 * Replaces raw phone number with masked representation while retaining all booking details.
 */
function sanitizeBookingForPublic(bookingDoc) {
  if (!bookingDoc) return bookingDoc;
  const obj = typeof bookingDoc.toObject === 'function' ? bookingDoc.toObject() : { ...bookingDoc };
  if (obj.phoneNumber) {
    obj.phoneNumber = maskPhoneNumber(obj.phoneNumber);
  }
  return obj;
}

module.exports = {
  maskPhoneNumber,
  sanitizeBookingForPublic
};
