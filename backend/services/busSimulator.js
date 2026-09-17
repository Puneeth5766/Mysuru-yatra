const Bus = require('../models/Bus');
const { BUS_SPEED_KMH } = require('../config/constants');
const { getDistanceFromLatLonInKm, deg2rad } = require('../utils/etaCalculator');

// In-memory state to keep track of simulation progress for each bus
const simulatorState = {};
let intervalId = null;
let globalIo = null;

// Configuration
const TICK_RATE_MS = 3000; // Update every 3 seconds

// Calculate how many km the bus travels in one tick
// Speed = 25 km/h -> 25 / 3600 km/s -> * 3 for 3 seconds
const DISTANCE_PER_TICK_KM = (BUS_SPEED_KMH / 3600) * (TICK_RATE_MS / 1000);

const calculateInterpolatedLocation = (stopA, stopB, progress) => {
  return {
    latitude: stopA.latitude + (stopB.latitude - stopA.latitude) * progress,
    longitude: stopA.longitude + (stopB.longitude - stopA.longitude) * progress,
  };
};

const calculateBearing = (startLat, startLng, destLat, destLng) => {
  startLat = deg2rad(startLat);
  startLng = deg2rad(startLng);
  destLat = deg2rad(destLat);
  destLng = deg2rad(destLng);

  const y = Math.sin(destLng - startLng) * Math.cos(destLat);
  const x = Math.cos(startLat) * Math.sin(destLat) -
            Math.sin(startLat) * Math.cos(destLat) * Math.cos(destLng - startLng);
  
  let brng = Math.atan2(y, x);
  brng = brng * (180 / Math.PI); // radians to degrees
  return (brng + 360) % 360; // normalize to 0-360
};

const tick = async () => {
  try {
    const activeBuses = await Bus.find({ status: 'active' }).populate('assignedRoute');

    for (const bus of activeBuses) {
      if (!bus.assignedRoute || !bus.assignedRoute.stops || bus.assignedRoute.stops.length < 2) {
        continue;
      }

      const stops = bus.assignedRoute.stops;
      const busId = bus._id.toString();

      if (!simulatorState[busId]) {
        simulatorState[busId] = {
          currentStopIndex: 0,
          exactLocation: {
            latitude: stops[0].latitude,
            longitude: stops[0].longitude
          }
        };
      }

      let state = simulatorState[busId];
      
      let currentStop = stops[state.currentStopIndex];
      let nextStop = stops[state.currentStopIndex + 1];
      
      // Calculate total distance of current segment
      let segmentDistanceKm = getDistanceFromLatLonInKm(currentStop, nextStop);
      
      // If segment is basically 0, jump to next stop
      if (segmentDistanceKm < 0.001) {
        state.currentStopIndex += 1;
        if (state.currentStopIndex >= stops.length - 1) {
          state.currentStopIndex = 0;
        }
        currentStop = stops[state.currentStopIndex];
        nextStop = stops[state.currentStopIndex + 1];
        segmentDistanceKm = getDistanceFromLatLonInKm(currentStop, nextStop);
        state.exactLocation = { latitude: currentStop.latitude, longitude: currentStop.longitude };
      }

      // Calculate how far along the segment we are right now
      const distanceFromStartOfSegment = getDistanceFromLatLonInKm(currentStop, state.exactLocation);
      const newDistance = distanceFromStartOfSegment + DISTANCE_PER_TICK_KM;
      
      let progress = newDistance / segmentDistanceKm;

      if (progress >= 1.0) {
        // Reached next stop, carry over remainder
        state.currentStopIndex += 1;
        if (state.currentStopIndex >= stops.length - 1) {
          state.currentStopIndex = 0;
        }
        
        const remainderKm = newDistance - segmentDistanceKm;
        
        currentStop = stops[state.currentStopIndex];
        nextStop = stops[state.currentStopIndex + 1];
        segmentDistanceKm = getDistanceFromLatLonInKm(currentStop, nextStop);
        
        // Safety check if next segment is also very short
        if (segmentDistanceKm > 0) {
          progress = remainderKm / segmentDistanceKm;
        } else {
          progress = 0;
        }
      }

      const newLocation = calculateInterpolatedLocation(currentStop, nextStop, progress);
      state.exactLocation = newLocation;

      const bearing = calculateBearing(currentStop.latitude, currentStop.longitude, nextStop.latitude, nextStop.longitude);
      const timestamp = new Date();

      bus.currentLocation = {
        latitude: newLocation.latitude,
        longitude: newLocation.longitude,
        updatedAt: timestamp
      };
      
      await bus.save();
      console.log(`[Simulator DB Write] Bus ${bus.busNumber} updated to Lat: ${newLocation.latitude.toFixed(5)}, Lng: ${newLocation.longitude.toFixed(5)} at ${BUS_SPEED_KMH} km/h (bearing: ${bearing.toFixed(1)}°)`);

      // Broadcast location to all clients
      if (globalIo) {
        const payload = {
          busId: busId, // explicitly string
          busNumber: bus.busNumber,
          routeId: bus.assignedRoute._id.toString(),
          route: bus.assignedRoute,
          latitude: newLocation.latitude,
          longitude: newLocation.longitude,
          bearing: bearing, // New field for rotating icons
          timestamp: timestamp
        };
        globalIo.emit('busLocationUpdate', payload);
      }
    }
  } catch (error) {
    console.error('[Simulator Error]:', error);
  }
};

exports.start = (io) => {
  if (intervalId) return; 
  globalIo = io;
  console.log(`[Simulator Startup] Starting Bus GPS Simulator (Speed: ${BUS_SPEED_KMH} km/h, Tick: ${TICK_RATE_MS}ms)`);
  
  // Log how many active buses exist on startup
  Bus.countDocuments({ status: 'active' }).then(count => {
    console.log(`[Simulator Startup] Found ${count} active buses to simulate.`);
  });

  intervalId = setInterval(tick, TICK_RATE_MS);
};

exports.stop = () => {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[Simulator] Stopped Bus GPS Simulator.');
  }
};
