/**
 * Fare & Seat Availability Engine (WP6)
 * Calculates distance-based fare between boarding and destination stops,
 * and verifies seat capacity against active bookings.
 */

const { getDistanceFromLatLonInKm } = require('./etaCalculator');
const Route = require('../models/Route');
const Stop = require('../models/Stop');
const Bus = require('../models/Bus');
const Booking = require('../models/Booking');

// KSRTC / Mysore City Bus Standard Fare Structure
const FARE_CONFIG = {
  BASE_DISTANCE_KM: 2.0,
  BASE_FARE: 10,       // ₹10 base fare for up to 2 km
  PER_KM_RATE: 2.0,    // ₹2.00 per km thereafter
  MIN_FARE: 10,        // Minimum ₹10
  MAX_FARE: 50,        // Ceiling for local municipal route
  STAGE_ROUNDING: 5,   // City bus stages rounded to convenient ₹5 increments
  DEFAULT_BUS_CAPACITY: 40 // Default passenger seating capacity
};

/**
 * Calculates distance in kilometers between two stops along a route
 */
async function calculateStopDistanceKm(routeId, boardingStopName, destinationStopName) {
  if (!boardingStopName || !destinationStopName) {
    return 1.0;
  }

  // 1. Check if confirmed stops with chainage exist in Stop collection
  const confirmedStops = await Stop.find({ route: routeId, confirmed: true }).sort({ chainage: 1 });
  if (confirmedStops && confirmedStops.length > 0) {
    const boardStop = confirmedStops.find(s => s.name.trim().toLowerCase() === boardingStopName.trim().toLowerCase());
    const destStop = confirmedStops.find(s => s.name.trim().toLowerCase() === destinationStopName.trim().toLowerCase());

    if (boardStop && destStop) {
      if (typeof boardStop.chainage === 'number' && typeof destStop.chainage === 'number') {
        const deltaMeters = Math.abs(destStop.chainage - boardStop.chainage);
        return Math.max(0.5, Math.round((deltaMeters / 1000.0) * 10) / 10);
      }
      // Fallback to Haversine
      const directKm = getDistanceFromLatLonInKm(
        { latitude: boardStop.latitude, longitude: boardStop.longitude },
        { latitude: destStop.latitude, longitude: destStop.longitude }
      );
      // Multiply by 1.25 road winding factor
      return Math.max(0.5, Math.round(directKm * 1.25 * 10) / 10);
    }
  }

  // 2. Check embedded stops in Route model
  const route = await Route.findById(routeId);
  if (route && route.stops && route.stops.length > 0) {
    const boardStop = route.stops.find(s => s.name.trim().toLowerCase() === boardingStopName.trim().toLowerCase());
    const destStop = route.stops.find(s => s.name.trim().toLowerCase() === destinationStopName.trim().toLowerCase());

    if (boardStop && destStop) {
      const directKm = getDistanceFromLatLonInKm(
        { latitude: boardStop.latitude, longitude: boardStop.longitude },
        { latitude: destStop.latitude, longitude: destStop.longitude }
      );
      return Math.max(0.5, Math.round(directKm * 1.25 * 10) / 10);
    }

    // If order known by index, approximate along route length
    const bIdx = route.stops.findIndex(s => s.name.trim().toLowerCase() === boardingStopName.trim().toLowerCase());
    const dIdx = route.stops.findIndex(s => s.name.trim().toLowerCase() === destinationStopName.trim().toLowerCase());
    if (bIdx !== -1 && dIdx !== -1 && route.totalLengthMeters > 0) {
      const fraction = Math.abs(dIdx - bIdx) / Math.max(1, route.stops.length - 1);
      const approxMeters = fraction * route.totalLengthMeters;
      return Math.max(0.5, Math.round((approxMeters / 1000.0) * 10) / 10);
    }
  }

  // Fallback default
  return 3.5;
}

/**
 * Calculates fare based on distance in kilometers
 */
function calculateFareForDistance(distanceKm, seats = 1) {
  const seatsCount = Math.max(1, parseInt(seats, 10) || 1);
  const dist = Math.max(0.5, parseFloat(distanceKm) || 1.0);

  let farePerSeat = FARE_CONFIG.BASE_FARE;
  if (dist > FARE_CONFIG.BASE_DISTANCE_KM) {
    farePerSeat += (dist - FARE_CONFIG.BASE_DISTANCE_KM) * FARE_CONFIG.PER_KM_RATE;
  }

  // Round to nearest ₹5 (city bus stage rounding)
  farePerSeat = Math.round(farePerSeat / FARE_CONFIG.STAGE_ROUNDING) * FARE_CONFIG.STAGE_ROUNDING;
  farePerSeat = Math.max(FARE_CONFIG.MIN_FARE, Math.min(FARE_CONFIG.MAX_FARE, farePerSeat));

  const totalFare = farePerSeat * seatsCount;

  return {
    distanceKm: Math.round(dist * 10) / 10,
    farePerSeat,
    seats: seatsCount,
    totalFare,
    baseFare: FARE_CONFIG.BASE_FARE,
    perKmRate: FARE_CONFIG.PER_KM_RATE,
    currency: '₹',
    breakdownText: `${seatsCount} seat(s) × ₹${farePerSeat} (${Math.round(dist * 10) / 10} km) = ₹${totalFare}`
  };
}

/**
 * Computes live seat availability for a route and assigned bus
 */
async function getSeatAvailability(routeId, busId = null) {
  let targetBus = null;
  if (busId) {
    targetBus = await Bus.findById(busId);
  } else {
    // Pick active or assigned bus for the route
    targetBus = await Bus.findOne({ assignedRoute: routeId, status: 'active' }) ||
                 await Bus.findOne({ assignedRoute: routeId });
  }

  const capacity = targetBus?.capacity || FARE_CONFIG.DEFAULT_BUS_CAPACITY;

  // Count reserved seats from all active (booked or used) bookings
  // Filter for today or active route
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const activeBookings = await Booking.find({
    route: routeId,
    status: { $in: ['booked', 'used'] },
    createdAt: { $gte: startOfDay }
  });

  const bookedSeats = activeBookings.reduce((sum, b) => sum + (b.seats || 1), 0);
  const availableSeats = Math.max(0, capacity - bookedSeats);

  return {
    routeId,
    busId: targetBus ? targetBus._id : null,
    busNumber: targetBus ? targetBus.busNumber : 'Unassigned Bus',
    totalCapacity: capacity,
    bookedSeats,
    availableSeats,
    isFull: availableSeats <= 0,
    utilizationPercent: Math.min(100, Math.round((bookedSeats / capacity) * 100))
  };
}

module.exports = {
  FARE_CONFIG,
  calculateStopDistanceKm,
  calculateFareForDistance,
  getSeatAvailability
};
