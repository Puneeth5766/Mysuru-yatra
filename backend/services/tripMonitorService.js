const Trip = require('../models/Trip');
const Bus = require('../models/Bus');
const socketService = require('./socketService');

let monitorIntervalId = null;

const SIGNAL_LOST_THRESHOLD_SEC = 60; // 60 seconds of silence -> signal-lost
const AUTO_END_THRESHOLD_SEC = 300;   // 5 minutes (300s) of silence -> auto-ended

const checkActiveTrips = async () => {
  try {
    const activeTrips = await Trip.find({ status: 'active' }).populate('bus');
    const now = Date.now();

    for (const trip of activeTrips) {
      if (!trip.bus) continue;

      const lastPingTimeMs = trip.lastPingTime ? new Date(trip.lastPingTime).getTime() : new Date(trip.startTime).getTime();
      const timeSincePingSec = Math.floor((now - lastPingTimeMs) / 1000);

      // Auto-end trip if inactive for 5 minutes (300 seconds)
      if (timeSincePingSec >= AUTO_END_THRESHOLD_SEC) {
        trip.status = 'auto-ended';
        trip.endTime = new Date();
        await trip.save();

        const bus = trip.bus;
        bus.liveStatus = 'simulated';
        await bus.save();

        console.log(`[Trip Auto-End] Bus ${bus.busNumber} trip ${trip._id} auto-ended (no ping for ${timeSincePingSec}s). Simulator handoff complete.`);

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
          type: 'auto-ended',
          trip: {
            _id: trip._id,
            bus: { _id: bus._id, busNumber: bus.busNumber },
            status: 'auto-ended',
            startTime: trip.startTime,
            endTime: trip.endTime,
            durationSeconds,
            pingCount: trip.pingCount
          }
        });
        continue;
      }

      // Mark as signal-lost if inactive for 60 seconds
      if (timeSincePingSec >= SIGNAL_LOST_THRESHOLD_SEC && trip.bus.liveStatus === 'live') {
        const bus = trip.bus;
        bus.liveStatus = 'signal-lost';
        await bus.save();

        console.warn(`[Signal Lost] Bus ${bus.busNumber} no ping received for ${timeSincePingSec}s during active trip ${trip._id}. Status updated to signal-lost.`);

        socketService.broadcastStatusUpdate({
          busId: bus._id.toString(),
          busNumber: bus.busNumber,
          liveStatus: 'signal-lost',
          source: 'live',
          tripId: trip._id.toString(),
          timestamp: new Date()
        });
      }
    }
  } catch (error) {
    console.error('[Trip Monitor Error]:', error);
  }
};

exports.start = (intervalMs = 10000) => {
  if (monitorIntervalId) return;
  console.log(`[Trip Monitor Startup] Trip background monitor started (check interval: ${intervalMs}ms)`);
  monitorIntervalId = setInterval(checkActiveTrips, intervalMs);
};

exports.stop = () => {
  if (monitorIntervalId) {
    clearInterval(monitorIntervalId);
    monitorIntervalId = null;
    console.log('[Trip Monitor] Stopped Trip background monitor.');
  }
};
