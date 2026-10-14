const Route = require('../models/Route');
const Trip = require('../models/Trip');
const LocationLog = require('../models/LocationLog');
const { calculatePercentile } = require('../utils/geoCalculations');
const { projectPointToLine } = require('../utils/routeGeometry');

const PROFILE_VERSION = 'v1.0.0';
const DEFAULT_BIN_SIZE_METERS = 250;
const LOW_CONFIDENCE_THRESHOLD = 3; // Low confidence if fewer than 3 trips contributed

/**
 * Builds or rebuilds the 250m binned speed and halt profile for Route 1851
 * using all cleaned trips available in the database.
 * 
 * @param {string} [routeId] Optional route ID (defaults to Route 1851)
 * @param {number} [binSizeMeters=250] Bin width along the polyline
 * @returns {Promise<Object>} Updated route profile document
 */
async function buildRouteProfile(routeId, binSizeMeters = DEFAULT_BIN_SIZE_METERS) {
  let route;
  if (routeId) {
    route = await Route.findById(routeId);
  } else {
    route = await Route.findOne({
      $or: [
        { name: 'Depot Route 1851 (Imported)' },
        { name: '1851' }
      ]
    });
  }

  if (!route) {
    throw new Error('Target route not found for profile generation.');
  }

  if (!route.geometry || !route.geometry.vertices || route.geometry.vertices.length < 2) {
    throw new Error('Route geometry missing. Run route geometry builder first.');
  }

  const vertices = route.geometry.vertices;
  const totalLengthMeters = route.totalLengthMeters || vertices[vertices.length - 1].chainageMeters;
  const numBins = Math.max(1, Math.ceil(totalLengthMeters / binSizeMeters));

  // Find all cleaned trips for this route
  const trips = await Trip.find({
    route: route._id,
    cleaningVersion: { $ne: null }
  }).sort({ startTime: 1 });

  if (!trips || trips.length === 0) {
    throw new Error(`No cleaned trips found for route ${route._id}.`);
  }

  const tripIds = trips.map(t => t._id);
  const tripStartDates = trips.map(t => t.startTime).filter(Boolean);
  const tripEndDates = trips.map(t => t.endTime).filter(Boolean);

  const dateRange = {
    start: tripStartDates.length > 0 ? new Date(Math.min(...tripStartDates.map(d => d.getTime()))) : new Date(),
    end: tripEndDates.length > 0 ? new Date(Math.max(...tripEndDates.map(d => d.getTime()))) : new Date()
  };

  // Prepare bin data structures: binSpeeds[binIndex] = Array of { tripId, speed }
  const binSpeeds = Array.from({ length: numBins }, () => []);

  // Fetch usable moving pings for all cleaned trips
  for (const t of trips) {
    const movingPings = await LocationLog.find({
      trip: t._id,
      'flags.usable': true,
      'metrics.motionState': 'moving'
    }).sort({ deviceTimestamp: 1 });

    for (const p of movingPings) {
      const match = projectPointToLine({ latitude: p.latitude, longitude: p.longitude }, vertices);
      const binIdx = Math.min(numBins - 1, Math.floor(match.alongRouteDistanceMeters / binSizeMeters));
      binSpeeds[binIdx].push({
        tripId: t._id.toString(),
        speed: p.speed
      });
    }
  }

  // Calculate speed statistics per bin
  const bins = [];
  for (let i = 0; i < numBins; i++) {
    const startChainage = i * binSizeMeters;
    const endChainage = Math.min(totalLengthMeters, (i + 1) * binSizeMeters);
    const observations = binSpeeds[i];

    const distinctTrips = new Set(observations.map(o => o.tripId));
    const sampleCount = distinctTrips.size;
    const speeds = observations.map(o => o.speed).sort((a, b) => a - b);

    let medianSpeed = 0;
    let meanSpeed = 0;
    let p10Speed = 0;
    let p90Speed = 0;

    if (speeds.length > 0) {
      medianSpeed = calculatePercentile(speeds, 50);
      meanSpeed = speeds.reduce((sum, s) => sum + s, 0) / speeds.length;
      p10Speed = calculatePercentile(speeds, 10);
      p90Speed = calculatePercentile(speeds, 90);
    } else {
      // Fallback speed if bin had zero moving observations (e.g. constant halt area):
      // inherit route average moving speed (~28.8 km/h)
      medianSpeed = 28.8;
      meanSpeed = 28.8;
      p10Speed = 20.0;
      p90Speed = 35.0;
    }

    bins.push({
      binIndex: i,
      startChainageMeters: startChainage,
      endChainageMeters: Math.round(endChainage * 10) / 10,
      sampleCount,
      medianSpeedKmh: Math.round(medianSpeed * 10) / 10,
      meanSpeedKmh: Math.round(meanSpeed * 10) / 10,
      p10SpeedKmh: Math.round(p10Speed * 10) / 10,
      p90SpeedKmh: Math.round(p90Speed * 10) / 10,
      lowConfidence: sampleCount < LOW_CONFIDENCE_THRESHOLD
    });
  }

  // Collect and project in-route halts along route chainage
  const routeHalts = [];
  for (const t of trips) {
    if (!t.halts || t.halts.length === 0) continue;
    const inRouteHalts = t.halts.filter(h => h.layoverType === 'in-route');

    for (const h of inRouteHalts) {
      const match = projectPointToLine({ latitude: h.latitude, longitude: h.longitude }, vertices);
      
      // Cluster halts occurring within 100m along the line
      const existingHaltCluster = routeHalts.find(rh => Math.abs(rh.chainageMeters - match.alongRouteDistanceMeters) < 100);

      if (existingHaltCluster) {
        existingHaltCluster.sampleCount += 1;
        existingHaltCluster.totalDurationSeconds += h.durationSeconds;
        existingHaltCluster.avgDurationSeconds = Math.round(existingHaltCluster.totalDurationSeconds / existingHaltCluster.sampleCount);
      } else {
        routeHalts.push({
          chainageMeters: Math.round(match.alongRouteDistanceMeters * 10) / 10,
          avgDurationSeconds: h.durationSeconds,
          totalDurationSeconds: h.durationSeconds,
          sampleCount: 1,
          latitude: h.latitude,
          longitude: h.longitude
        });
      }
    }
  }

  // Clean cluster totals before saving
  const formattedHalts = routeHalts.map(({ totalDurationSeconds, ...rest }) => rest);

  const profile = {
    version: PROFILE_VERSION,
    binSizeMeters,
    tripsUsed: tripIds,
    dateRange,
    bins,
    halts: formattedHalts,
    generatedAt: new Date()
  };

  route.profile = profile;
  await route.save();

  return {
    route,
    profile,
    binsCount: bins.length,
    haltsCount: formattedHalts.length,
    tripsCount: tripIds.length
  };
}

module.exports = {
  PROFILE_VERSION,
  DEFAULT_BIN_SIZE_METERS,
  buildRouteProfile
};
