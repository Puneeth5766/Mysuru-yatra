const express = require('express');
const router = express.Router();
const Route = require('../models/Route');
const Bus = require('../models/Bus');
const Stop = require('../models/Stop');
const { calculateETA, calculateProfileETA } = require('../utils/etaCalculator');

// Helper to format a public route object without exposing raw depot identifiers
async function formatPublicRoute(route) {
  const confirmedStops = await Stop.find({ route: route._id, confirmed: true }).sort({ chainage: 1 });

  const stops = confirmedStops.length > 0
    ? confirmedStops.map(s => ({
        id: s._id,
        name: s.name,
        nameKannada: s.nameKannada,
        location: s.location,
        chainage: s.chainage,
        type: s.type
      }))
    : (route.stops || []).map(s => ({
        id: s._id,
        name: s.name,
        location: { latitude: s.latitude, longitude: s.longitude },
        chainage: 0,
        type: 'regular'
      }));

  return {
    _id: route._id,
    name: route.name,
    displayName: route.displayName || (route.dataSource === 'real-depot' ? 'Route 1851 (name pending)' : route.name),
    dataSource: route.dataSource || 'demo',
    provenanceNote: route.provenanceNote || (route.dataSource === 'real-depot' ? 'Recorded GPS trip, 1 Sep 2026' : 'Simulated demonstration route'),
    directionLabel: route.directionLabel || (route.dataSource === 'real-depot' ? 'outbound, recorded' : 'outbound'),
    stopsPending: route.stopsPending !== undefined ? route.stopsPending : (stops.length < 2),
    totalLengthMeters: route.totalLengthMeters || 0,
    startPoint: route.startPoint,
    endPoint: route.endPoint,
    geometry: route.geometry?.coordinates && route.geometry.coordinates.length > 0
      ? { type: 'LineString', coordinates: route.geometry.coordinates }
      : null,
    stops
  };
}

// Public route to get all routes
router.get('/routes', async (req, res) => {
  try {
    const routes = await Route.find();
    const formatted = await Promise.all(routes.map(formatPublicRoute));
    res.status(200).json(formatted);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Public route to get single route detail
router.get('/routes/:id', async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) return res.status(404).json({ message: 'Route not found' });
    const formatted = await formatPublicRoute(route);
    res.status(200).json(formatted);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Public route to get all active buses
router.get('/buses', async (req, res) => {
  try {
    const buses = await Bus.find({ status: 'active' }).populate('assignedRoute');
    res.status(200).json(buses);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Public route to get ETAs for a specific route
router.get('/routes/:id/etas', async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) return res.status(404).json({ message: 'Route not found' });

    // Find nearest active bus or replay bus on this route
    const buses = await Bus.find({ assignedRoute: route._id, status: 'active' });
    const targetBus = buses.find(b => b.currentLocation);

    // Fetch confirmed stops first, fallback to route.stops
    const confirmedStops = await Stop.find({ route: route._id, confirmed: true }).sort({ chainage: 1 });
    const stopsToEstimate = confirmedStops.length > 0 ? confirmedStops : route.stops;

    const etas = stopsToEstimate.map(stop => {
      if (!targetBus || !targetBus.currentLocation) {
        return {
          stopId: stop._id,
          etaMinutes: null,
          basis: 'no active vehicle on route',
          sampleCount: 0,
          lowConfidence: true
        };
      }

      if (route.dataSource === 'real-depot') {
        const profileEta = calculateProfileETA(route, targetBus.currentLocation, stop);
        return {
          stopId: stop._id,
          etaMinutes: profileEta.etaMinutes,
          basis: profileEta.basis,
          sampleCount: profileEta.sampleCount,
          lowConfidence: profileEta.lowConfidence,
          distanceRemainingKm: profileEta.distanceRemainingKm
        };
      } else {
        const stopLat = stop.location ? stop.location.latitude : stop.latitude;
        const stopLon = stop.location ? stop.location.longitude : stop.longitude;
        const eta = calculateETA(targetBus.currentLocation, { latitude: stopLat, longitude: stopLon });
        return {
          stopId: stop._id,
          etaMinutes: eta,
          basis: 'placeholder-speed',
          sampleCount: 0,
          lowConfidence: true
        };
      }
    });

    res.status(200).json({ routeId: route._id, etas });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
