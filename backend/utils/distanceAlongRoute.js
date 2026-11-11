const { haversineDistanceMeters } = require('./geoCalculations');
const { projectPointToSegment, calculateLineChainage } = require('./routeGeometry');
const monitoringConfig = require('../config/monitoringConfig');

const DEFAULT_OFF_ROUTE_TOLERANCE_METERS = 100;
const DEFAULT_PASSED_TOLERANCE_METERS = 25; // 25m hysteresis past stop before marking passed

/**
 * Ensures vertices have along-route chainage in meters.
 * If not present, calculates line chainage.
 * 
 * @param {Array<{latitude: number, longitude: number, chainageMeters?: number}>} vertices 
 * @returns {Array<{latitude: number, longitude: number, chainageMeters: number}>}
 */
function ensureVerticesChainage(vertices) {
  if (!Array.isArray(vertices) || vertices.length === 0) return [];
  if (vertices[0].chainageMeters !== undefined && vertices[vertices.length - 1].chainageMeters !== undefined) {
    return vertices;
  }
  return calculateLineChainage(vertices);
}

/**
 * Projects a bus GPS position onto a route polyline.
 * Snaps to the nearest segment within offRouteToleranceMeters.
 * 
 * @param {Object} busLocation - { latitude: number, longitude: number }
 * @param {Array} routeVertices - Array of vertices (with or without chainageMeters)
 * @param {Object} [options]
 * @param {number} [options.offRouteToleranceMeters=100]
 * @returns {{
 *   isOffRoute: boolean,
 *   alongRouteDistanceMeters: number | null,
 *   crossTrackDistanceMeters: number,
 *   nearestPoint: { latitude: number, longitude: number } | null,
 *   segmentIndex: number
 * }}
 */
function projectBusAlongRoute(busLocation, routeVertices, options = {}) {
  const tolerance = options.offRouteToleranceMeters || DEFAULT_OFF_ROUTE_TOLERANCE_METERS;

  if (!busLocation || typeof busLocation.latitude !== 'number' || typeof busLocation.longitude !== 'number') {
    return {
      isOffRoute: true,
      alongRouteDistanceMeters: null,
      crossTrackDistanceMeters: Infinity,
      nearestPoint: null,
      segmentIndex: -1
    };
  }

  const vertices = ensureVerticesChainage(routeVertices);
  if (vertices.length === 0) {
    return {
      isOffRoute: true,
      alongRouteDistanceMeters: null,
      crossTrackDistanceMeters: Infinity,
      nearestPoint: null,
      segmentIndex: -1
    };
  }

  if (vertices.length === 1) {
    const dist = haversineDistanceMeters(busLocation.latitude, busLocation.longitude, vertices[0].latitude, vertices[0].longitude);
    const isOffRoute = dist > tolerance;
    return {
      isOffRoute,
      alongRouteDistanceMeters: isOffRoute ? null : 0,
      crossTrackDistanceMeters: Math.round(dist * 10) / 10,
      nearestPoint: { latitude: vertices[0].latitude, longitude: vertices[0].longitude },
      segmentIndex: 0
    };
  }

  let minDistance = Infinity;
  let bestProj = null;
  let bestSegmentIdx = 0;
  let bestChainage = 0;

  for (let i = 0; i < vertices.length - 1; i++) {
    const A = vertices[i];
    const B = vertices[i + 1];

    const { distanceMeters, projectedPoint, t } = projectPointToSegment(busLocation, A, B);

    if (distanceMeters < minDistance) {
      minDistance = distanceMeters;
      bestProj = projectedPoint;
      bestSegmentIdx = i;

      const segLength = (B.chainageMeters !== undefined && A.chainageMeters !== undefined)
        ? (B.chainageMeters - A.chainageMeters)
        : haversineDistanceMeters(A.latitude, A.longitude, B.latitude, B.longitude);

      bestChainage = (A.chainageMeters || 0) + t * segLength;
    }
  }

  const roundedMinDist = Math.round(minDistance * 10) / 10;
  const isOffRoute = minDistance > tolerance;

  return {
    isOffRoute,
    alongRouteDistanceMeters: isOffRoute ? null : Math.round(bestChainage * 10) / 10,
    crossTrackDistanceMeters: roundedMinDist,
    nearestPoint: bestProj,
    segmentIndex: bestSegmentIdx
  };
}

/**
 * Calculates remaining along-route distance to a target stop.
 * 
 * @param {number | null} busChainage - Bus along-route chainage in meters (null if off-route)
 * @param {number} stopChainage - Stop along-route chainage in meters
 * @param {Object} [options]
 * @param {number} [options.passedToleranceMeters=25]
 * @returns {{
 *   remainingMeters: number | null,
 *   hasPassed: boolean,
 *   isOffRoute: boolean
 * }}
 */
function calculateRemainingDistanceToStop(busChainage, stopChainage, options = {}) {
  const passedTol = options.passedToleranceMeters || DEFAULT_PASSED_TOLERANCE_METERS;

  if (busChainage === null || busChainage === undefined || isNaN(busChainage)) {
    return {
      remainingMeters: null,
      hasPassed: false,
      isOffRoute: true
    };
  }

  const diff = stopChainage - busChainage;

  if (diff < -passedTol) {
    return {
      remainingMeters: 0,
      hasPassed: true,
      isOffRoute: false
    };
  }

  return {
    remainingMeters: Math.max(0, Math.round(diff * 10) / 10),
    hasPassed: false,
    isOffRoute: false
  };
}

/**
 * Pure evaluation function for stop proximity alerts.
 * Implements hysteresis, jumping fallback, and multi-threshold triggering.
 * 
 * Stages:
 * - 'idle': Bus is far (> approachingThreshold)
 * - 'approaching': Bus is within approachingThreshold (~400m)
 * - 'leave_now': Bus is within leaveNowThreshold (~100m)
 * - 'passed': Bus passed the stop
 * 
 * @param {Object} params
 * @param {Object} params.busLocation - { latitude: number, longitude: number }
 * @param {Array} params.routeVertices - Route line coordinates/vertices
 * @param {number} params.stopChainage - Stop along-route distance in meters
 * @param {number | null} [params.lastRemainingMeters=null] - Previous remaining distance
 * @param {string} [params.currentStage='idle'] - 'idle' | 'approaching' | 'leave_now' | 'passed'
 * @param {number} [params.approachingThreshold] - Default 400m
 * @param {number} [params.leaveNowThreshold] - Default 100m
 * @param {number} [params.offRouteToleranceMeters] - Default 100m
 * @param {number} [params.passedToleranceMeters] - Default 25m
 * @returns {{
 *   shouldAlert: boolean,
 *   alertType: 'approaching' | 'leave_now' | 'passed' | null,
 *   remainingMeters: number | null,
 *   alongRouteDistanceMeters: number | null,
 *   crossTrackDistanceMeters: number,
 *   isOffRoute: boolean,
 *   hasPassed: boolean,
 *   isJumped: boolean,
 *   nextStage: 'idle' | 'approaching' | 'leave_now' | 'passed'
 * }}
 */
function evaluateStopProximity({
  busLocation,
  routeVertices,
  stopChainage,
  lastRemainingMeters = null,
  currentStage = 'idle',
  approachingThreshold = monitoringConfig.STOP_APPROACHING_TRIGGER_METERS,
  leaveNowThreshold = monitoringConfig.STOP_ALERT_TRIGGER_METERS,
  offRouteToleranceMeters = DEFAULT_OFF_ROUTE_TOLERANCE_METERS,
  passedToleranceMeters = DEFAULT_PASSED_TOLERANCE_METERS
}) {
  const projection = projectBusAlongRoute(busLocation, routeVertices, {
    offRouteToleranceMeters
  });

  if (projection.isOffRoute) {
    return {
      shouldAlert: false,
      alertType: null,
      remainingMeters: null,
      alongRouteDistanceMeters: null,
      crossTrackDistanceMeters: projection.crossTrackDistanceMeters,
      isOffRoute: true,
      hasPassed: false,
      isJumped: false,
      nextStage: currentStage // maintain state while temporarily off-route
    };
  }

  const busChainage = projection.alongRouteDistanceMeters;
  const rawDiff = stopChainage - busChainage;

  // Case 1: Bus has passed beyond the stop + passed tolerance
  if (rawDiff < -passedToleranceMeters) {
    // Jump-over fallback: if previous ping was outside the leave-now zone (or far)
    // and between two pings the bus jumped right past the stop, fire leave_now immediately!
    const jumped = (
      currentStage !== 'leave_now' &&
      currentStage !== 'passed' &&
      lastRemainingMeters !== null &&
      lastRemainingMeters > leaveNowThreshold
    );

    if (jumped) {
      return {
        shouldAlert: true,
        alertType: 'leave_now',
        remainingMeters: 0,
        alongRouteDistanceMeters: busChainage,
        crossTrackDistanceMeters: projection.crossTrackDistanceMeters,
        isOffRoute: false,
        hasPassed: true,
        isJumped: true,
        nextStage: 'passed'
      };
    }

    return {
      shouldAlert: currentStage !== 'passed',
      alertType: currentStage !== 'passed' ? 'passed' : null,
      remainingMeters: 0,
      alongRouteDistanceMeters: busChainage,
      crossTrackDistanceMeters: projection.crossTrackDistanceMeters,
      isOffRoute: false,
      hasPassed: true,
      isJumped: false,
      nextStage: 'passed'
    };
  }

  const remainingMeters = Math.max(0, Math.round(rawDiff * 10) / 10);

  // Case 2: Bus is within leave-now threshold (~100m)
  if (remainingMeters <= leaveNowThreshold) {
    if (currentStage !== 'leave_now' && currentStage !== 'passed') {
      return {
        shouldAlert: true,
        alertType: 'leave_now',
        remainingMeters,
        alongRouteDistanceMeters: busChainage,
        crossTrackDistanceMeters: projection.crossTrackDistanceMeters,
        isOffRoute: false,
        hasPassed: false,
        isJumped: false,
        nextStage: 'leave_now'
      };
    }

    return {
      shouldAlert: false,
      alertType: null,
      remainingMeters,
      alongRouteDistanceMeters: busChainage,
      crossTrackDistanceMeters: projection.crossTrackDistanceMeters,
      isOffRoute: false,
      hasPassed: false,
      isJumped: false,
      nextStage: currentStage
    };
  }

  // Case 3: Bus is within approaching threshold (~400m)
  if (remainingMeters <= approachingThreshold) {
    if (currentStage === 'idle') {
      return {
        shouldAlert: true,
        alertType: 'approaching',
        remainingMeters,
        alongRouteDistanceMeters: busChainage,
        crossTrackDistanceMeters: projection.crossTrackDistanceMeters,
        isOffRoute: false,
        hasPassed: false,
        isJumped: false,
        nextStage: 'approaching'
      };
    }

    return {
      shouldAlert: false,
      alertType: null,
      remainingMeters,
      alongRouteDistanceMeters: busChainage,
      crossTrackDistanceMeters: projection.crossTrackDistanceMeters,
      isOffRoute: false,
      hasPassed: false,
      isJumped: false,
      nextStage: currentStage
    };
  }

  // Case 4: Far from stop (> approachingThreshold)
  return {
    shouldAlert: false,
    alertType: null,
    remainingMeters,
    alongRouteDistanceMeters: busChainage,
    crossTrackDistanceMeters: projection.crossTrackDistanceMeters,
    isOffRoute: false,
    hasPassed: false,
    isJumped: false,
    nextStage: 'idle'
  };
}

module.exports = {
  ensureVerticesChainage,
  projectBusAlongRoute,
  calculateRemainingDistanceToStop,
  evaluateStopProximity
};
