const Bus = require('../models/Bus');
const Trip = require('../models/Trip');
const LocationLog = require('../models/LocationLog');
const { BUS_SPEED_KMH } = require('../config/constants');
const { getDistanceFromLatLonInKm, deg2rad } = require('../utils/etaCalculator');
const socketService = require('./socketService');

// In-memory state to keep track of simulation progress for each bus
const simulatorState = {};
let intervalId = null;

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

/**
 * Finds the closest route stop index to a given coordinate
 */
const findNearestStopIndex = (stops, location) => {
  if (!location || !location.latitude || !location.longitude) return 0;
  let nearestIndex = 0;
  let minDistance = Infinity;

  for (let i = 0; i < stops.length - 1; i++) {
    const d = getDistanceFromLatLonInKm(location, stops[i]);
    if (d < minDistance) {
      minDistance = d;
      nearestIndex = i;
    }
  }
  return nearestIndex;
};

const tick = async () => {
  try {
    // 1. Fetch buses marked active
    const activeBuses = await Bus.find({ status: 'active' }).populate('assignedRoute');

    // 2. Fetch all currently active driver trips to identify buses controlled by live drivers
    const activeTrips = await Trip.find({ status: 'active' });
    const liveBusIdSet = new Set(activeTrips.map(t => t.bus.toString()));

    for (const bus of activeBuses) {
      const busId = bus._id.toString();

      // SIMULATOR HANDOFF: Skip bus if driver has an active trip or bus is live/signal-lost
      if (liveBusIdSet.has(busId) || bus.liveStatus === 'live' || bus.liveStatus === 'signal-lost') {
        if (!simulatorState[busId] || !simulatorState[busId].wasLive) {
          console.log(`[Simulator Handoff] Bus ${bus.busNumber} is actively controlled by driver phone. Skipping simulation.`);
        }
        simulatorState[busId] = {
          ...(simulatorState[busId] || {}),
          wasLive: true
        };
        continue;
      }

      if (!bus.assignedRoute || !bus.assignedRoute.stops || bus.assignedRoute.stops.length < 2) {
        continue;
      }

      const stops = bus.assignedRoute.stops;

      // When returning from live trip to simulated, resume from bus's last position on route
      if (!simulatorState[busId] || simulatorState[busId].wasLive) {
        const resumeIndex = findNearestStopIndex(stops, bus.currentLocation);
        const resumeLocation = (bus.currentLocation && bus.currentLocation.latitude)
          ? { latitude: bus.currentLocation.latitude, longitude: bus.currentLocation.longitude }
          : { latitude: stops[0].latitude, longitude: stops[0].longitude };

        simulatorState[busId] = {
          currentStopIndex: resumeIndex,
          exactLocation: resumeLocation,
          wasLive: false
        };
        console.log(`[Simulator Handoff Resume] Bus ${bus.busNumber} returned to simulated movement at (${resumeLocation.latitude.toFixed(5)}, ${resumeLocation.longitude.toFixed(5)}) nearest stop #${resumeIndex} (${stops[resumeIndex].name || 'stop'})`);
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

      let progress = segmentDistanceKm > 0 ? (newDistance / segmentDistanceKm) : 1;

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
        speed: BUS_SPEED_KMH,
        bearing: bearing,
        heading: bearing,
        source: 'simulated',
        updatedAt: timestamp
      };

      // Ensure liveStatus is simulated
      if (bus.liveStatus !== 'simulated') {
        bus.liveStatus = 'simulated';
      }

      await bus.save();

      // Broadcast location to all clients (including source and liveStatus)
      const payload = {
        busId: busId,
        busNumber: bus.busNumber,
        routeId: bus.assignedRoute._id.toString(),
        route: bus.assignedRoute,
        latitude: newLocation.latitude,
        longitude: newLocation.longitude,
        bearing: bearing,
        speed: BUS_SPEED_KMH,
        timestamp: timestamp,
        source: 'simulated',
        liveStatus: 'simulated'
      };

      socketService.broadcastLocationUpdate(payload);

      // Simulator logging is strictly DISABLED by default. Simulated positions are not research data.
      // If explicitly enabled via environment, mark rows with source "simulated" so they can always be excluded.
      if (process.env.SIMULATOR_LOGGING_ENABLED === 'true') {
        try {
          let simTrip = await Trip.findOne({ bus: bus._id, source: 'simulated', status: 'active' });
          if (!simTrip) {
            simTrip = await Trip.create({
              bus: bus._id,
              route: bus.assignedRoute._id,
              source: 'simulated',
              startTime: timestamp,
              status: 'active'
            });
          }
          await LocationLog.create({
            bus: bus._id,
            route: bus.assignedRoute._id,
            trip: simTrip._id,
            latitude: newLocation.latitude,
            longitude: newLocation.longitude,
            speed: BUS_SPEED_KMH,
            heading: bearing,
            accuracy: 5,
            altitude: 700,
            deviceTimestamp: timestamp,
            serverReceiveTime: timestamp,
            source: 'simulated'
          });
        } catch (logErr) {
          console.warn('[Simulator Log Warning]:', logErr.message);
        }
      }
    }
  } catch (error) {
    console.error('[Simulator Error]:', error);
  }
};

exports.start = (io) => {
  if (io) {
    socketService.init(io);
  }
  if (intervalId) return;

  console.log(`[Simulator Startup] Starting Bus GPS Simulator (Speed: ${BUS_SPEED_KMH} km/h, Tick: ${TICK_RATE_MS}ms)`);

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
