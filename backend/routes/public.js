const express = require('express');
const router = express.Router();
const Route = require('../models/Route');
const Bus = require('../models/Bus');

// Public route to get all routes
router.get('/routes', async (req, res) => {
  try {
    const routes = await Route.find();
    res.status(200).json(routes);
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

const { calculateETA } = require('../utils/etaCalculator');

// Public route to get ETAs for a specific route
router.get('/routes/:id/etas', async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) return res.status(404).json({ message: 'Route not found' });

    // Find nearest active bus on this route
    const buses = await Bus.find({ assignedRoute: route._id, status: 'active' });
    
    // For each stop, we'll just find the ETA of the first bus for simplicity in Phase 2
    // A robust system would track direction and distance. Here we just use calculateETA.
    const etas = route.stops.map(stop => {
      if (buses.length === 0 || !buses[0].currentLocation) {
        return { stopId: stop._id, etaMinutes: null };
      }
      const eta = calculateETA(buses[0].currentLocation, { latitude: stop.latitude, longitude: stop.longitude });
      return { stopId: stop._id, etaMinutes: eta };
    });

    res.status(200).json({ routeId: route._id, etas });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
