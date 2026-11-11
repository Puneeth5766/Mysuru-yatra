const Trip = require('../models/Trip');
const Bus = require('../models/Bus');
const socketService = require('../services/socketService');
const heartbeatService = require('../services/heartbeatService');

/**
 * Driver endpoint to start a trip
 */
exports.startTrip = async (req, res) => {
  try {
    const bus = req.bus;

    if (!bus.assignedRoute) {
      return res.status(400).json({
        message: 'Bus does not have an assigned route. A trip cannot be started without a route.'
      });
    }

    // Check if an active trip already exists for this bus
    const existingActiveTrip = await Trip.findOne({ bus: bus._id, status: 'active' });
    if (existingActiveTrip) {
      return res.status(409).json({
        message: `Bus already has an active trip in progress (Trip ID: ${existingActiveTrip._id}). You must end the current trip before starting a new one.`,
        tripId: existingActiveTrip._id,
        startTime: existingActiveTrip.startTime
      });
    }

    const routeId = bus.assignedRoute._id || bus.assignedRoute;

    const trip = new Trip({
      bus: bus._id,
      route: routeId,
      startTime: new Date(),
      status: 'active',
      source: 'driver-phone',
      lastPingTime: new Date(),
      pingCount: 0
    });

    await trip.save();

    // Record trip start in heartbeat service for real driver
    heartbeatService.recordTripStart(bus, trip);

    // Set bus live status to 'live'
    bus.liveStatus = 'live';
    await bus.save();

    console.log(`[Trip Start] Bus ${bus.busNumber} started trip ${trip._id} on route ${bus.assignedRoute.name || routeId}`);

    // Broadcast status change
    socketService.broadcastStatusUpdate({
      busId: bus._id.toString(),
      busNumber: bus.busNumber,
      liveStatus: 'live',
      source: 'live',
      tripId: trip._id.toString(),
      timestamp: trip.startTime
    });

    socketService.broadcastTripUpdate({
      type: 'started',
      trip: {
        _id: trip._id,
        bus: { _id: bus._id, busNumber: bus.busNumber },
        route: { _id: routeId, name: bus.assignedRoute.name || routeId },
        startTime: trip.startTime,
        status: trip.status,
        source: trip.source,
        pingCount: 0
      }
    });

    res.status(201).json({
      message: 'Trip started successfully',
      trip: {
        id: trip._id,
        bus: bus.busNumber,
        route: bus.assignedRoute.name || routeId,
        startTime: trip.startTime,
        status: trip.status
      }
    });
  } catch (error) {
    console.error('[Trip Start Error]:', error);
    res.status(500).json({ message: 'Server error starting trip', error: error.message });
  }
};

/**
 * Driver endpoint to end a trip
 */
exports.endTrip = async (req, res) => {
  try {
    const bus = req.bus;

    const trip = await Trip.findOne({ bus: bus._id, status: 'active' });
    if (!trip) {
      return res.status(404).json({ message: 'No active trip found for this bus to end' });
    }

    trip.status = 'ended';
    trip.endTime = new Date();
    await trip.save();

    // Record trip end in heartbeat service
    heartbeatService.recordTripEnd(bus, trip);

    // Handoff back to simulator
    bus.liveStatus = 'simulated';
    await bus.save();

    console.log(`[Trip End] Bus ${bus.busNumber} ended trip ${trip._id}. Handoff back to simulator.`);

    // Broadcast status change
    socketService.broadcastStatusUpdate({
      busId: bus._id.toString(),
      busNumber: bus.busNumber,
      liveStatus: 'simulated',
      source: 'simulated',
      tripId: trip._id.toString(),
      timestamp: trip.endTime
    });

    const durationSeconds = Math.round((trip.endTime.getTime() - new Date(trip.startTime).getTime()) / 1000);

    socketService.broadcastTripUpdate({
      type: 'ended',
      trip: {
        _id: trip._id,
        bus: { _id: bus._id, busNumber: bus.busNumber },
        status: trip.status,
        startTime: trip.startTime,
        endTime: trip.endTime,
        durationSeconds,
        pingCount: trip.pingCount
      }
    });

    res.status(200).json({
      message: 'Trip ended successfully. Bus handed off to simulator.',
      trip: {
        id: trip._id,
        bus: bus.busNumber,
        status: trip.status,
        startTime: trip.startTime,
        endTime: trip.endTime,
        durationSeconds,
        pingCount: trip.pingCount
      }
    });
  } catch (error) {
    console.error('[Trip End Error]:', error);
    res.status(500).json({ message: 'Server error ending trip', error: error.message });
  }
};

/**
 * Driver endpoint to get current active trip status
 */
exports.getCurrentTrip = async (req, res) => {
  try {
    const trip = await Trip.findOne({ bus: req.bus._id, status: 'active' })
      .populate('route', 'name startPoint endPoint')
      .populate('bus', 'busNumber liveStatus');

    res.status(200).json({ trip: trip || null });
  } catch (error) {
    console.error('[Get Current Trip Error]:', error);
    res.status(500).json({ message: 'Server error fetching current trip', error: error.message });
  }
};

/**
 * Admin endpoint to list all trips with duration and ping counts
 */
exports.getAdminTrips = async (req, res) => {
  try {
    const { busId, status } = req.query;
    const query = {};

    if (busId) query.bus = busId;
    if (status) query.status = status;

    const trips = await Trip.find(query)
      .populate('bus', 'busNumber liveStatus')
      .populate('route', 'name startPoint endPoint')
      .sort({ startTime: -1 })
      .limit(100);

    const formattedTrips = trips.map(t => {
      const startTime = t.startTime ? new Date(t.startTime) : new Date();
      const startMs = !isNaN(startTime.getTime()) ? startTime.getTime() : Date.now();
      const endTime = t.endTime ? new Date(t.endTime) : (t.lastPingTime ? new Date(t.lastPingTime) : null);
      const endMs = (endTime && !isNaN(endTime.getTime())) ? endTime.getTime() : Date.now();
      const durationSeconds = Math.max(0, Math.round((endMs - startMs) / 1000));

      return {
        _id: t._id,
        bus: t.bus ? { id: t.bus._id, busNumber: t.bus.busNumber } : null,
        route: t.route ? { id: t.route._id, name: t.route.name } : null,
        startTime: t.startTime,
        endTime: t.endTime,
        status: t.status || 'ended',
        source: t.source || 'driver-phone',
        pingCount: t.pingCount || 0,
        durationSeconds: isNaN(durationSeconds) ? 0 : durationSeconds,
        durationFormatted: `${Math.floor((isNaN(durationSeconds) ? 0 : durationSeconds) / 60)}m ${(isNaN(durationSeconds) ? 0 : durationSeconds) % 60}s`,
        lastPingTime: t.lastPingTime
      };
    });

    res.status(200).json({
      count: formattedTrips.length,
      trips: formattedTrips
    });
  } catch (error) {
    console.error('[Admin Trips Error]:', error);
    res.status(500).json({ message: 'Server error retrieving trips', error: error.message });
  }
};
