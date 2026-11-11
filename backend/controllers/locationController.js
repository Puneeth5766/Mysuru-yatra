const Trip = require('../models/Trip');
const Bus = require('../models/Bus');
const Shift = require('../models/Shift');
const LocationLog = require('../models/LocationLog');
const socketService = require('../services/socketService');
const heartbeatService = require('../services/heartbeatService');
const alertService = require('../services/alertService');
const { getDistanceFromLatLonInKm, deg2rad } = require('../utils/etaCalculator');

function calculateBearing(startLat, startLng, destLat, destLng) {
  const sLat = deg2rad(startLat);
  const sLng = deg2rad(startLng);
  const dLat = deg2rad(destLat);
  const dLng = deg2rad(destLng);

  const y = Math.sin(dLng - sLng) * Math.cos(dLat);
  const x = Math.cos(sLat) * Math.sin(dLat) -
            Math.sin(sLat) * Math.cos(dLat) * Math.cos(dLng - sLng);

  let brng = Math.atan2(y, x);
  brng = brng * (180 / Math.PI);
  return (brng + 360) % 360;
}

/**
 * Parses any incoming timestamp format (ISO string, epoch ms/s, Date object)
 */
function parseTimestamp(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === 'number') {
    // Check if seconds or milliseconds
    const ms = val < 1e11 ? val * 1000 : val;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Driver endpoint to ingest a single location ping or batch of pings
 */
exports.ingestLocation = async (req, res) => {
  try {
    const bus = req.bus;

    // Check if bus has an active trip
    const trip = await Trip.findOne({ bus: bus._id, status: 'active' });
    if (!trip) {
      return res.status(400).json({
        message: 'No active trip for this bus. Please start a trip before submitting GPS location pings.'
      });
    }

    // Extract pings (support batch array, { pings: [...] }, { ping: {...} }, or flat ping object)
    let rawPings = [];
    if (Array.isArray(req.body)) {
      rawPings = req.body;
    } else if (Array.isArray(req.body.pings)) {
      rawPings = req.body.pings;
    } else if (req.body.ping && typeof req.body.ping === 'object') {
      rawPings = [req.body.ping];
    } else if (req.body && req.body.latitude !== undefined && req.body.longitude !== undefined) {
      rawPings = [req.body];
    }

    if (rawPings.length === 0) {
      return res.status(400).json({ message: 'No valid location pings provided in request body' });
    }

    const MAX_ACCURACY_METERS = Number(process.env.MAX_ACCURACY_METERS) || 50;
    const MAX_SPEED_KMH = Number(process.env.MAX_SPEED_KMH) || 120;
    const nowMs = Date.now();

    // Prepare pings with parsed dates
    const parsedPings = [];
    for (const raw of rawPings) {
      const ts = parseTimestamp(raw.timestamp || raw.deviceTimestamp || raw.time);
      parsedPings.push({
        raw,
        parsedDate: ts
      });
    }

    // Sort batch chronologically by device timestamp
    parsedPings.sort((a, b) => {
      const timeA = a.parsedDate ? a.parsedDate.getTime() : 0;
      const timeB = b.parsedDate ? b.parsedDate.getTime() : 0;
      return timeA - timeB;
    });

    let lastAcceptedLocation = trip.lastLocation || null;
    let lastAcceptedTimeMs = trip.lastPingTime ? new Date(trip.lastPingTime).getTime() : 0;

    const acceptedLogs = [];
    const rejectedPings = [];

    for (const item of parsedPings) {
      const p = item.raw;
      const pingDate = item.parsedDate;

      // 1. Validate Timestamp
      if (!pingDate) {
        rejectedPings.push({
          reason: 'Invalid or missing device timestamp',
          ping: p
        });
        continue;
      }

      const pingTimeMs = pingDate.getTime();

      // Timestamp cannot be far in the future (> 60 seconds ahead of server clock)
      if (pingTimeMs > nowMs + 60000) {
        rejectedPings.push({
          reason: `Timestamp is in the future (${pingDate.toISOString()} vs server ${new Date(nowMs).toISOString()})`,
          timestamp: pingDate,
          ping: p
        });
        continue;
      }

      // Ignore duplicates and out-of-order older pings
      if (trip.pingCount > 0 && pingTimeMs <= lastAcceptedTimeMs) {
        rejectedPings.push({
          reason: 'Duplicate or out-of-order ping (timestamp must be strictly newer than last accepted ping)',
          timestamp: pingDate,
          ping: p
        });
        continue;
      }

      // 2. Validate numeric coordinates
      const lat = Number(p.latitude);
      const lon = Number(p.longitude);

      if (isNaN(lat) || lat < -90 || lat > 90) {
        rejectedPings.push({
          reason: `Invalid latitude: ${p.latitude}. Must be a valid number between -90 and 90.`,
          timestamp: pingDate,
          ping: p
        });
        continue;
      }

      if (isNaN(lon) || lon < -180 || lon > 180) {
        rejectedPings.push({
          reason: `Invalid longitude: ${p.longitude}. Must be a valid number between -180 and 180.`,
          timestamp: pingDate,
          ping: p
        });
        continue;
      }

      // 3. Validate GPS accuracy
      if (p.accuracy !== undefined && p.accuracy !== null) {
        const accuracy = Number(p.accuracy);
        if (isNaN(accuracy) || accuracy < 0) {
          rejectedPings.push({
            reason: `Invalid accuracy value: ${p.accuracy}`,
            timestamp: pingDate,
            ping: p
          });
          continue;
        }

        if (accuracy > MAX_ACCURACY_METERS) {
          rejectedPings.push({
            reason: `Poor accuracy: ${accuracy}m exceeds maximum allowed threshold of ${MAX_ACCURACY_METERS}m`,
            timestamp: pingDate,
            ping: p
          });
          continue;
        }
      }

      // 4. Calculate or validate speed and heading
      let calculatedSpeed = null;
      let calculatedHeading = null;
      let distKm = 0;
      let dtSec = 0;

      if (lastAcceptedLocation && lastAcceptedLocation.latitude && lastAcceptedLocation.longitude) {
        distKm = getDistanceFromLatLonInKm(
          { latitude: lastAcceptedLocation.latitude, longitude: lastAcceptedLocation.longitude },
          { latitude: lat, longitude: lon }
        );
        dtSec = (pingTimeMs - lastAcceptedTimeMs) / 1000;

        if (dtSec > 0) {
          const impliedSpeedKmh = (distKm / dtSec) * 3600;

          // Reject physically impossible jumps (implied speed > MAX_SPEED_KMH)
          if (impliedSpeedKmh > MAX_SPEED_KMH) {
            rejectedPings.push({
              reason: `Physically impossible jump: Implied speed of ${impliedSpeedKmh.toFixed(1)} km/h exceeds maximum threshold (${MAX_SPEED_KMH} km/h)`,
              impliedSpeedKmh: Math.round(impliedSpeedKmh),
              distanceKm: distKm.toFixed(3),
              timeDeltaSec: dtSec.toFixed(1),
              timestamp: pingDate,
              ping: p
            });
            continue;
          }

          calculatedSpeed = impliedSpeedKmh;
        } else {
          calculatedSpeed = 0;
        }

        // Calculate heading if moved more than 2 meters
        if (distKm > 0.002) {
          calculatedHeading = calculateBearing(
            lastAcceptedLocation.latitude,
            lastAcceptedLocation.longitude,
            lat,
            lon
          );
        } else if (lastAcceptedLocation.heading !== undefined) {
          calculatedHeading = lastAcceptedLocation.heading;
        }
      }

      // Determine final speed (use provided speed if valid number, else calculated)
      let finalSpeed = 0;
      if (p.speed !== undefined && p.speed !== null && !isNaN(Number(p.speed)) && Number(p.speed) >= 0) {
        finalSpeed = Number(p.speed);
      } else if (calculatedSpeed !== null) {
        finalSpeed = calculatedSpeed;
      }

      // Determine final heading (use provided heading/bearing if valid, else calculated)
      let finalHeading = 0;
      const rawHeading = p.heading !== undefined ? p.heading : p.bearing;
      if (rawHeading !== undefined && rawHeading !== null && !isNaN(Number(rawHeading))) {
        finalHeading = (Number(rawHeading) + 360) % 360;
      } else if (calculatedHeading !== null) {
        finalHeading = calculatedHeading;
      }

      const finalAccuracy = (p.accuracy !== undefined && p.accuracy !== null) ? Number(p.accuracy) : null;
      const finalAltitude = (p.altitude !== undefined && p.altitude !== null) ? Number(p.altitude) : null;

      // Ping is valid and accepted!
      const logEntry = {
        bus: bus._id,
        route: trip.route,
        trip: trip._id,
        latitude: lat,
        longitude: lon,
        speed: Math.round(finalSpeed * 10) / 10,
        heading: Math.round(finalHeading * 10) / 10,
        accuracy: finalAccuracy,
        altitude: finalAltitude,
        deviceTimestamp: pingDate,
        serverReceiveTime: new Date(),
        source: 'driver-phone'
      };

      acceptedLogs.push(logEntry);

      lastAcceptedLocation = {
        latitude: lat,
        longitude: lon,
        speed: finalSpeed,
        heading: finalHeading,
        accuracy: finalAccuracy,
        altitude: finalAltitude,
        timestamp: pingDate
      };
      lastAcceptedTimeMs = pingTimeMs;
    }

    // Log rejected pings with specific reasons
    for (const r of rejectedPings) {
      console.warn(`[Location Ingestion Rejected] Bus ${bus.busNumber}: ${r.reason}`);
    }

    if (acceptedLogs.length > 0) {
      // 1. Store accepted logs in LocationLog collection
      await LocationLog.insertMany(acceptedLogs);

      const latestLog = acceptedLogs[acceptedLogs.length - 1];

      // 2. Update Trip
      trip.pingCount += acceptedLogs.length;
      trip.lastPingTime = latestLog.deviceTimestamp;
      trip.lastLocation = {
        latitude: latestLog.latitude,
        longitude: latestLog.longitude,
        speed: latestLog.speed,
        heading: latestLog.heading,
        accuracy: latestLog.accuracy,
        altitude: latestLog.altitude,
        timestamp: latestLog.deviceTimestamp
      };
      await trip.save();

      // 3. Update Bus currentLocation in DB
      bus.currentLocation = {
        latitude: latestLog.latitude,
        longitude: latestLog.longitude,
        speed: latestLog.speed,
        bearing: latestLog.heading,
        heading: latestLog.heading,
        accuracy: latestLog.accuracy,
        altitude: latestLog.altitude,
        source: 'live',
        updatedAt: latestLog.deviceTimestamp
      };
      bus.liveStatus = 'live';
      await bus.save();

      // 4. Broadcast through the same Socket.IO event 'busLocationUpdate'
      const payload = {
        busId: bus._id.toString(),
        busNumber: bus.busNumber,
        routeId: bus.assignedRoute ? (bus.assignedRoute._id ? bus.assignedRoute._id.toString() : bus.assignedRoute.toString()) : null,
        route: bus.assignedRoute,
        latitude: latestLog.latitude,
        longitude: latestLog.longitude,
        bearing: latestLog.heading,
        speed: latestLog.speed,
        accuracy: latestLog.accuracy,
        timestamp: latestLog.deviceTimestamp,
        source: 'live',
        liveStatus: 'live'
      };
      socketService.broadcastLocationUpdate(payload);

      console.log(`[Location Ingested] Bus ${bus.busNumber}: Accepted ${acceptedLogs.length} ping(s), Rejected ${rejectedPings.length}. Position: (${latestLog.latitude.toFixed(5)}, ${latestLog.longitude.toFixed(5)}), Speed: ${latestLog.speed} km/h, Heading: ${latestLog.heading}°`);

      // 5. Update Heartbeat / Last-Seen state for real driver
      const clientStatus = req.body.clientStatus || (rawPings[0] && rawPings[0].clientStatus) || 'ok';
      heartbeatService.recordDriverPing(bus, latestLog, clientStatus);
    }

    res.status(200).json({
      message: `Processed ${rawPings.length} ping(s): ${acceptedLogs.length} accepted, ${rejectedPings.length} rejected`,
      acceptedCount: acceptedLogs.length,
      rejectedCount: rejectedPings.length,
      rejected: rejectedPings.map(r => ({ reason: r.reason, timestamp: r.timestamp })),
      currentLocation: acceptedLogs.length > 0 ? bus.currentLocation : null
    });
  } catch (error) {
    console.error('[Location Ingestion Error]:', error);
    res.status(500).json({ message: 'Server error processing location pings', error: error.message });
  }
};

/**
 * Driver endpoint to report lightweight client status events:
 * 'ok', 'permission_denied', 'position_unavailable', or 'timeout'.
 */
exports.reportDriverStatus = async (req, res) => {
  try {
    const bus = req.bus;
    const rawStatus = req.body.status || req.body.clientStatus;

    if (!rawStatus) {
      return res.status(400).json({ message: 'Missing client status in request body' });
    }

    const state = heartbeatService.recordDriverStatus(bus, rawStatus);

    // If permission is denied, proactively raise PERMISSION_DENIED alert
    if (state.clientStatus === 'permission_denied') {
      const activeShift = await Shift.findOne({ bus: bus._id, active: true });
      const dedupKey = `PERMISSION_DENIED:${bus._id}:${new Date().toISOString().slice(0, 10)}`;

      await alertService.raise({
        type: alertService.ALERT_TYPES.PERMISSION_DENIED,
        bus: bus._id,
        route: bus.assignedRoute ? (bus.assignedRoute._id || bus.assignedRoute) : null,
        shift: activeShift ? activeShift._id : null,
        driverCodeRef: bus._id.toString(),
        message: `Driver on Bus ${bus.busNumber} reported geolocation permission denied.`,
        severity: 'critical',
        dedupKey
      });
    }

    res.status(200).json({
      message: 'Driver status recorded successfully',
      clientStatus: state.clientStatus,
      timestamp: state.lastPingTime
    });
  } catch (error) {
    console.error('[Report Driver Status Error]:', error);
    res.status(500).json({ message: 'Server error updating driver status', error: error.message });
  }
};
