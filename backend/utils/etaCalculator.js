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
