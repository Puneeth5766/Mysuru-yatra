const { BUS_SPEED_KMH } = require('../config/constants');

/**
 * Calculates straight-line distance using the Haversine formula
 * @param {Object} loc1 - { latitude, longitude }
 * @param {Object} loc2 - { latitude, longitude }
 * @returns {Number} - Distance in kilometers
 */
function getDistanceFromLatLonInKm(loc1, loc2) {
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(loc2.latitude - loc1.latitude);  
  const dLon = deg2rad(loc2.longitude - loc1.longitude); 
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(deg2rad(loc1.latitude)) * Math.cos(deg2rad(loc2.latitude)) * 
    Math.sin(dLon/2) * Math.sin(dLon/2)
    ; 
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  const d = R * c; // Distance in km
  return d;
}

function deg2rad(deg) {
  return deg * (Math.PI/180);
}

/**
 * Calculates estimated time of arrival based on straight-line distance
 * @param {Object} currentLocation - { latitude, longitude }
 * @param {Object} targetLocation - { latitude, longitude }
 * @param {Number} speedKmh - Average speed in km/h
 * @returns {Number} - ETA in minutes
 */
exports.calculateETA = (currentLocation, targetLocation, speedKmh = BUS_SPEED_KMH) => {
  if (!currentLocation || !targetLocation) return null;
  const distanceKm = getDistanceFromLatLonInKm(currentLocation, targetLocation);
  const hours = distanceKm / speedKmh;
  const minutes = hours * 60;
  return Math.ceil(minutes); // Round up to nearest minute
};

// Export getDistanceFromLatLonInKm for the simulator to use
exports.getDistanceFromLatLonInKm = getDistanceFromLatLonInKm;
exports.deg2rad = deg2rad;

const { projectPointToLine } = require('./routeGeometry');

/**
 * Route-profile-based ETA estimation for real-depot routes with confirmed stops.
 * Sums traversal time bin by bin using 250m profile speeds plus expected ahead halt durations.
 * 
 * @param {Object} route Route document with profile and geometry
 * @param {Object} busLocation { latitude, longitude }
 * @param {Object} targetStop Stop document { location: { latitude, longitude }, chainage }
 * @returns {Object} ETA estimation with basis, sampleCount, and confidence
 */
exports.calculateProfileETA = (route, busLocation, targetStop) => {
  // If not real-depot or missing profile/stops, return standard placeholder
  if (
    !route ||
    route.dataSource !== 'real-depot' ||
    !route.profile ||
    !route.profile.bins ||
    route.profile.bins.length === 0 ||
    !route.geometry ||
    !route.geometry.vertices ||
    route.geometry.vertices.length < 2 ||
    !targetStop
  ) {
    const fallbackTarget = targetStop ? (targetStop.location || targetStop) : null;
    const fallbackMinutes = exports.calculateETA(busLocation, fallbackTarget);
    return {
      etaMinutes: fallbackMinutes,
      basis: 'placeholder-speed (demo or unprofiled route)',
      sampleCount: 0,
      lowConfidence: true,
      isFallback: true
    };
  }

  const stopLat = targetStop.location ? targetStop.location.latitude : targetStop.latitude;
  const stopLon = targetStop.location ? targetStop.location.longitude : targetStop.longitude;
  const targetStopLoc = { latitude: stopLat, longitude: stopLon };

  // Match bus location to route line
  const busMatch = projectPointToLine(busLocation, route.geometry.vertices);

  // If bus is off-route (> 100m), fall back with notice
  if (busMatch.isOffRoute) {
    const fallbackMinutes = exports.calculateETA(busLocation, targetStopLoc);
    return {
      etaMinutes: fallbackMinutes,
      basis: 'fallback-off-route (bus > 100m from route line)',
      sampleCount: route.profile.tripsUsed?.length || 1,
      lowConfidence: true,
      isFallback: true
    };
  }

  // Get stop chainage
  let stopChainage = targetStop.chainage;
  if (stopChainage === undefined || stopChainage === null) {
    const stopMatch = projectPointToLine(targetStopLoc, route.geometry.vertices);
    stopChainage = stopMatch.alongRouteDistanceMeters;
  }

  const busChainage = busMatch.alongRouteDistanceMeters;

  // If stop is behind bus, return notice
  if (stopChainage < busChainage) {
    return {
      etaMinutes: 0,
      basis: 'stop-passed (target stop is behind current bus location)',
      sampleCount: route.profile.tripsUsed?.length || 1,
      lowConfidence: false,
      isFallback: false,
      distanceRemainingKm: 0
    };
  }

  const distanceRemainingMeters = stopChainage - busChainage;

  // Sum travel time across 250m bins in [busChainage, stopChainage]
  let totalTravelHours = 0;
  for (const bin of route.profile.bins) {
    if (bin.endChainageMeters > busChainage && bin.startChainageMeters < stopChainage) {
      const overlapStart = Math.max(bin.startChainageMeters, busChainage);
      const overlapEnd = Math.min(bin.endChainageMeters, stopChainage);
      const overlapMeters = Math.max(0, overlapEnd - overlapStart);

      const binSpeedKmh = Math.max(5, bin.medianSpeedKmh || 28.8);
      totalTravelHours += (overlapMeters / 1000) / binSpeedKmh;
    }
  }

  // Add expected duration of ahead in-route halts in [busChainage, stopChainage]
  let aheadHaltsDurationSec = 0;
  let aheadHaltsCount = 0;
  if (route.profile.halts && Array.isArray(route.profile.halts)) {
    for (const h of route.profile.halts) {
      if (h.chainageMeters > busChainage && h.chainageMeters < stopChainage) {
        aheadHaltsDurationSec += (h.avgDurationSeconds || 0);
        aheadHaltsCount++;
      }
    }
  }

  const totalSeconds = totalTravelHours * 3600 + aheadHaltsDurationSec;
  const etaMinutes = Math.max(1, Math.ceil(totalSeconds / 60));

  const sampleCount = route.profile.tripsUsed?.length || 1;
  const lowConfidence = sampleCount < 3;

  return {
    etaMinutes,
    basis: `based on ${sampleCount} recorded trip(s)`,
    sampleCount,
    lowConfidence,
    isFallback: false,
    distanceRemainingKm: Math.round((distanceRemainingMeters / 1000) * 100) / 100,
    aheadHaltsCount,
    aheadHaltsDurationSec
  };
};
