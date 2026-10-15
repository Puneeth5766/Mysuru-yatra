/**
 * Pure calculation utilities for GPS research data processing.
 * All functions are deterministic and side-effect free.
 */

const EARTH_RADIUS_METERS = 6371000;

/**
 * Calculates great-circle distance between two geographic coordinates using Haversine formula.
 * @param {number} lat1 Latitude of point 1 in degrees
 * @param {number} lon1 Longitude of point 1 in degrees
 * @param {number} lat2 Latitude of point 2 in degrees
 * @param {number} lon2 Longitude of point 2 in degrees
 * @returns {number} Distance in meters
 */
function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  if (typeof lat1 === 'object' && lat1 !== null && typeof lon1 === 'object' && lon1 !== null) {
    const p1 = lat1;
    const p2 = lon1;
    lat1 = p1.latitude !== undefined ? p1.latitude : p1.lat;
    lon1 = p1.longitude !== undefined ? p1.longitude : (p1.lon !== undefined ? p1.lon : p1.lng);
    lat2 = p2.latitude !== undefined ? p2.latitude : p2.lat;
    lon2 = p2.longitude !== undefined ? p2.longitude : (p2.lon !== undefined ? p2.lon : p2.lng);
  }

  if (lat1 === lat2 && lon1 === lon2) return 0;

  const toRad = (deg) => (deg * Math.PI) / 180;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const deltaPhi = toRad(lat2 - lat1);
  const deltaLambda = toRad(lon2 - lon1);

  const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
            Math.cos(phi1) * Math.cos(phi2) *
            Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);

  // Clamp to prevent floating point domain errors in Math.asin / Math.atan2
  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));

  return EARTH_RADIUS_METERS * c;
}

/**
 * Derives implied vehicle speed between consecutive location pings.
 * @param {number} distanceMeters Distance in meters
 * @param {number} dtSeconds Time delta in seconds
 * @returns {number} Speed in km/h
 */
function calculateImpliedSpeedKmh(distanceMeters, dtSeconds) {
  if (!dtSeconds || dtSeconds <= 0) return 0;
  const speedMps = distanceMeters / dtSeconds;
  return speedMps * 3.6; // convert m/s to km/h
}

/**
 * Converts an Excel serial date number to a JavaScript UTC Date object.
 * 
 * In Excel's 1900 date system, serial 25569.0 represents 1970-01-01 00:00:00 (Unix epoch).
 * Since depot pings are logged in local Indian Standard Time (Asia/Kolkata, UTC+05:30),
 * the offset is subtracted to store the timestamp as an absolute UTC Date.
 * 
 * @param {number} serial Excel date serial (e.g. 46266.596655092595)
 * @param {number} timeZoneOffsetHours Offset from UTC (default 5.5 for Asia/Kolkata)
 * @returns {Date} Absolute UTC Date object
 */
function excelSerialToDate(serial, timeZoneOffsetHours = 5.5) {
  if (typeof serial !== 'number' || isNaN(serial)) {
    throw new Error('Invalid Excel serial date: ' + serial);
  }
  // Days since Unix epoch (1970-01-01)
  const daysSinceEpoch = serial - 25569.0;
  const msFromEpoch = daysSinceEpoch * 86400 * 1000;
  const offsetMs = timeZoneOffsetHours * 3600 * 1000;
  const utcMs = Math.round(msFromEpoch - offsetMs);
  return new Date(utcMs);
}

/**
 * Computes a given percentile (e.g. 10th, 50th, 90th) from a sorted array of numbers.
 * Uses linear interpolation (standard percentile method).
 * 
 * @param {number[]} sortedNumbers Pre-sorted array of numbers (ascending)
 * @param {number} percentile Percentile to compute (0 to 100)
 * @returns {number}
 */
function calculatePercentile(sortedNumbers, percentile) {
  if (!sortedNumbers || sortedNumbers.length === 0) return 0;
  if (sortedNumbers.length === 1) return sortedNumbers[0];

  const p = Math.max(0, Math.min(100, percentile));
  const index = (p / 100) * (sortedNumbers.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;

  if (lower === upper) return sortedNumbers[lower];
  return sortedNumbers[lower] * (1 - weight) + sortedNumbers[upper] * weight;
}

module.exports = {
  EARTH_RADIUS_METERS,
  haversineDistanceMeters,
  calculateImpliedSpeedKmh,
  excelSerialToDate,
  calculatePercentile
};
