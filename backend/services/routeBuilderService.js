const Route = require('../models/Route');
const Trip = require('../models/Trip');
const LocationLog = require('../models/LocationLog');
const { haversineDistanceMeters } = require('../utils/geoCalculations');
const {
  simplifyDouglasPeucker,
  smoothChaikin,
  calculateLineChainage
} = require('../utils/routeGeometry');

const GEOMETRY_VERSION = 'v1.0.0';
const DEFAULT_SIMPLIFY_TOLERANCE_METERS = 8;
const MAX_ALLOWED_LENGTH_VARIANCE_PERCENT = 2.0; // Max 2% variance from cleaned trip distance

/**
 * Builds and updates the simplified, chainage-annotated route line for Route 1851
 * using only cleaned, usable pings.
 * 
 * @param {Object} [options]
 * @param {number} [options.toleranceMeters=8] Distance tolerance for Douglas-Peucker
 * @param {boolean} [options.smoothing=true] Whether to apply light Chaikin smoothing
 * @returns {Promise<Object>} Route, vertices, and audit metrics
 */
async function buildRoute1851Geometry(options = {}) {
  const toleranceMeters = options.toleranceMeters || DEFAULT_SIMPLIFY_TOLERANCE_METERS;
  const applySmoothing = options.smoothing !== false;

  // 1. Locate Route 1851
  const route = await Route.findOne({
    $or: [
      { name: 'Depot Route 1851 (Imported)' },
      { name: '1851' }
    ]
  });

  if (!route) {
    throw new Error('Route 1851 not found in database. Run "npm run import:depot" first.');
  }

  // 2. Locate cleaned depot trip
  const trip = await Trip.findOne({
    route: route._id,
    source: 'depot-import'
  });

  if (!trip) {
    throw new Error('Imported depot trip for Route 1851 not found. Run "npm run import:depot" first.');
  }

  const cleanedTripDistanceMeters = (trip.summary?.totalDistanceKm || 17.53) * 1000;

  // 3. Query usable pings in chronological order
  const usablePings = await LocationLog.find({
    trip: trip._id,
    'flags.usable': true
  }).sort({ deviceTimestamp: 1, sourceRowNumber: 1 });

  if (!usablePings || usablePings.length < 2) {
    throw new Error(`Insufficient usable pings (${usablePings ? usablePings.length : 0}) found for trip ${trip._id}.`);
  }

  const pointCountBefore = usablePings.length;

  // 4. Remove stationary clusters (halts) and consecutive duplicate/near-identical points (< 2m)
  // Keeps the raw database records untouched while eliminating cluster bunching in the line geometry.
  const unbunchedPoints = [usablePings[0]];
  for (let i = 1; i < usablePings.length; i++) {
    const prev = unbunchedPoints[unbunchedPoints.length - 1];
    const curr = usablePings[i];
    const d = haversineDistanceMeters(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
    if (d >= 2.0 || i === usablePings.length - 1) {
      unbunchedPoints.push(curr);
    }
  }

  // 5. Douglas-Peucker simplification (5-10m tolerance)
  const simplifiedPoints = simplifyDouglasPeucker(unbunchedPoints, toleranceMeters);

  // 6. Light corner-preserving Chaikin smoothing
  let finalPoints = simplifiedPoints;
  if (applySmoothing) {
    finalPoints = smoothChaikin(simplifiedPoints, 1);
  }

  // 7. Calculate cumulative distance (chainage) along the polyline
  const vertices = calculateLineChainage(finalPoints);
  const totalLengthMeters = vertices[vertices.length - 1].chainageMeters;

  // 8. Length Verification against cleaned trip distance (2% limit)
  const variancePercent = Math.abs(totalLengthMeters - cleanedTripDistanceMeters) / cleanedTripDistanceMeters * 100;

  if (variancePercent > MAX_ALLOWED_LENGTH_VARIANCE_PERCENT) {
    const errorMsg = `Simplified route length (${totalLengthMeters.toFixed(1)}m) differs by ${variancePercent.toFixed(2)}% ` +
      `from cleaned trip distance (${cleanedTripDistanceMeters.toFixed(1)}m), exceeding the allowed ${MAX_ALLOWED_LENGTH_VARIANCE_PERCENT}% tolerance.`;
    console.error('ERROR in Route Geometry Builder:', errorMsg);
    throw new Error(errorMsg);
  }

  // 9. Persist geometry to Route model
  route.dataSource = 'real-depot';
  if (!route.displayName || route.displayName === 'Depot Route 1851 (Imported)') {
    route.displayName = 'Route 1851 (name pending)';
  }
  route.directionLabel = 'outbound, recorded';
  route.provenanceNote = 'Recorded GPS trip, 1 Sep 2026';
  route.totalLengthMeters = Math.round(totalLengthMeters * 100) / 100;
  
  route.geometry = {
    type: 'LineString',
    coordinates: vertices.map(v => [v.longitude, v.latitude]),
    vertices: vertices.map(v => ({
      latitude: v.latitude,
      longitude: v.longitude,
      chainageMeters: v.chainageMeters
    })),
    metadata: {
      sourceTrip: trip._id,
      toleranceMeters,
      pointCountBefore,
      pointCountAfter: vertices.length,
      totalLengthMeters: Math.round(totalLengthMeters * 100) / 100,
      geometryVersion: GEOMETRY_VERSION,
      generatedAt: new Date()
    }
  };

  await route.save();

  return {
    route,
    trip,
    vertices,
    pointCountBefore,
    pointCountAfter: vertices.length,
    totalLengthMeters,
    cleanedTripDistanceMeters,
    variancePercent,
    toleranceMeters,
    geometryVersion: GEOMETRY_VERSION
  };
}

module.exports = {
  GEOMETRY_VERSION,
  buildRoute1851Geometry
};
