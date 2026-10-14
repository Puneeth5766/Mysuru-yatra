const { haversineDistanceMeters } = require('./geoCalculations');

/**
 * Calculates perpendicular distance in meters from a point P to a line segment AB.
 * Uses equirectangular planar projection locally for segment precision.
 * 
 * @param {Object} P { latitude, longitude }
 * @param {Object} A { latitude, longitude }
 * @param {Object} B { latitude, longitude }
 * @returns {{ distanceMeters: number, projectedPoint: { latitude: number, longitude: number }, t: number }}
 */
function projectPointToSegment(P, A, B) {
  const avgLatRad = ((A.latitude + B.latitude) / 2) * (Math.PI / 180);
  const cosLat = Math.cos(avgLatRad);
  const DEG_TO_METERS = 111319.5;

  const dx = (B.longitude - A.longitude) * cosLat * DEG_TO_METERS;
  const dy = (B.latitude - A.latitude) * DEG_TO_METERS;
  const segLengthSq = dx * dx + dy * dy;

  if (segLengthSq === 0) {
    const dist = haversineDistanceMeters(P.latitude, P.longitude, A.latitude, A.longitude);
    return {
      distanceMeters: dist,
      projectedPoint: { latitude: A.latitude, longitude: A.longitude },
      t: 0
    };
  }

  const px = (P.longitude - A.longitude) * cosLat * DEG_TO_METERS;
  const py = (P.latitude - A.latitude) * DEG_TO_METERS;

  // Project P onto AB: t is fraction along AB [0, 1]
  const rawT = (px * dx + py * dy) / segLengthSq;
  const t = Math.max(0, Math.min(1, rawT));

  const projLat = A.latitude + t * (B.latitude - A.latitude);
  const projLon = A.longitude + t * (B.longitude - A.longitude);

  const distanceMeters = haversineDistanceMeters(P.latitude, P.longitude, projLat, projLon);

  return {
    distanceMeters,
    projectedPoint: { latitude: projLat, longitude: projLon },
    t
  };
}

/**
 * Ramer-Douglas-Peucker line simplification using Haversine perpendicular distance.
 * 
 * @param {Array<{latitude: number, longitude: number}>} points Polyline coordinates
 * @param {number} toleranceMeters Maximum deviation tolerance in meters (e.g. 5 to 10m)
 * @returns {Array<{latitude: number, longitude: number}>} Simplified polyline
 */
function simplifyDouglasPeucker(points, toleranceMeters = 8) {
  if (!points || points.length <= 2) return points ? [...points] : [];

  let maxDistance = 0;
  let index = 0;

  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const { distanceMeters } = projectPointToSegment(points[i], first, last);
    if (distanceMeters > maxDistance) {
      maxDistance = distanceMeters;
      index = i;
    }
  }

  if (maxDistance > toleranceMeters) {
    const left = simplifyDouglasPeucker(points.slice(0, index + 1), toleranceMeters);
    const right = simplifyDouglasPeucker(points.slice(index), toleranceMeters);
    return left.slice(0, left.length - 1).concat(right);
  } else {
    return [first, last];
  }
}

/**
 * Light corner-preserving Chaikin smoothing.
 * Replaces intermediate segments with 25% and 75% weighted cut vertices while preserving endpoints.
 * 
 * @param {Array<{latitude: number, longitude: number}>} points
 * @param {number} [iterations=1]
 * @returns {Array<{latitude: number, longitude: number}>}
 */
function smoothChaikin(points, iterations = 1) {
  if (!points || points.length <= 2 || iterations <= 0) return points ? [...points] : [];

  let current = [...points];

  for (let it = 0; it < iterations; it++) {
    const smoothed = [current[0]];
    for (let i = 0; i < current.length - 1; i++) {
      const p0 = current[i];
      const p1 = current[i + 1];

      // Q = 0.75 * p0 + 0.25 * p1
      const q = {
        latitude: 0.75 * p0.latitude + 0.25 * p1.latitude,
        longitude: 0.75 * p0.longitude + 0.25 * p1.longitude
      };
      // R = 0.25 * p0 + 0.75 * p1
      const r = {
        latitude: 0.25 * p0.latitude + 0.75 * p1.latitude,
        longitude: 0.25 * p0.longitude + 0.75 * p1.longitude
      };

      smoothed.push(q);
      smoothed.push(r);
    }
    smoothed.push(current[current.length - 1]);
    current = smoothed;
  }

  return current;
}

/**
 * Annotates each vertex of a polyline with its cumulative along-route distance (chainage) in meters.
 * 
 * @param {Array<{latitude: number, longitude: number}>} vertices
 * @returns {Array<{latitude: number, longitude: number, chainageMeters: number}>}
 */
function calculateLineChainage(vertices) {
  if (!vertices || vertices.length === 0) return [];

  const result = [{
    latitude: vertices[0].latitude,
    longitude: vertices[0].longitude,
    chainageMeters: 0
  }];

  let cumulativeDistance = 0;
  for (let i = 1; i < vertices.length; i++) {
    const segDist = haversineDistanceMeters(
      vertices[i - 1].latitude,
      vertices[i - 1].longitude,
      vertices[i].latitude,
      vertices[i].longitude
    );
    cumulativeDistance += segDist;
    result.push({
      latitude: vertices[i].latitude,
      longitude: vertices[i].longitude,
      chainageMeters: Math.round(cumulativeDistance * 100) / 100
    });
  }

  return result;
}

/**
 * Projects a point onto a chainage-annotated route line.
 * 
 * @param {Object} point { latitude, longitude }
 * @param {Array<{latitude: number, longitude: number, chainageMeters: number}>} vertices
 * @returns {{
 *   nearestPoint: { latitude: number, longitude: number },
 *   alongRouteDistanceMeters: number,
 *   crossTrackDistanceMeters: number,
 *   segmentIndex: number,
 *   isOffRoute: boolean
 * }}
 */
function projectPointToLine(point, vertices) {
  if (!vertices || vertices.length === 0) {
    return {
      nearestPoint: point,
      alongRouteDistanceMeters: 0,
      crossTrackDistanceMeters: 0,
      segmentIndex: 0,
      isOffRoute: false
    };
  }

  if (vertices.length === 1) {
    const dist = haversineDistanceMeters(point.latitude, point.longitude, vertices[0].latitude, vertices[0].longitude);
    return {
      nearestPoint: { latitude: vertices[0].latitude, longitude: vertices[0].longitude },
      alongRouteDistanceMeters: 0,
      crossTrackDistanceMeters: dist,
      segmentIndex: 0,
      isOffRoute: dist > 100
    };
  }

  let minDistance = Infinity;
  let bestProj = null;
  let bestSegmentIdx = 0;
  let bestChainage = 0;

  for (let i = 0; i < vertices.length - 1; i++) {
    const A = vertices[i];
    const B = vertices[i + 1];

    const { distanceMeters, projectedPoint, t } = projectPointToSegment(point, A, B);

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

  return {
    nearestPoint: bestProj,
    alongRouteDistanceMeters: Math.round(bestChainage * 100) / 100,
    crossTrackDistanceMeters: Math.round(minDistance * 100) / 100,
    segmentIndex: bestSegmentIdx,
    isOffRoute: minDistance > 100
  };
}

/**
 * Live GPS matching against route line with anti-backward-jitter protection.
 * 
 * @param {Object} currentLocation { latitude, longitude }
 * @param {Array} vertices Route vertices with chainageMeters
 * @param {number} [lastChainage=0] Previous matched chainage
 * @param {number} [maxBackwardsTolerance=15] Max allowable backward jump in meters before rejection
 * @returns {Object} Snapped point and guarded monotonic chainage
 */
function liveMatchLocation(currentLocation, vertices, lastChainage = 0, maxBackwardsTolerance = 15) {
  const match = projectPointToLine(currentLocation, vertices);

  let guardedChainage = match.alongRouteDistanceMeters;

  // If candidate chainage jumps backward further than tolerance, clamp to lastChainage
  if (match.alongRouteDistanceMeters < lastChainage - maxBackwardsTolerance) {
    guardedChainage = lastChainage;
  } else if (match.alongRouteDistanceMeters < lastChainage) {
    // Minor backward drift within tolerance (e.g. 5m noise at a traffic light): smooth to lastChainage
    guardedChainage = lastChainage;
  }

  return {
    ...match,
    alongRouteDistanceMeters: Math.round(guardedChainage * 100) / 100,
    rawMatchedChainage: match.alongRouteDistanceMeters,
    wasGuarded: guardedChainage !== match.alongRouteDistanceMeters
  };
}

/**
 * Calculates along-route distance between two geographic coordinates along the polyline.
 * 
 * @param {Object} point1 { latitude, longitude }
 * @param {Object} point2 { latitude, longitude }
 * @param {Array} vertices Route vertices with chainageMeters
 * @returns {number} Distance in meters
 */
function alongRouteDistanceBetween(point1, point2, vertices) {
  const proj1 = projectPointToLine(point1, vertices);
  const proj2 = projectPointToLine(point2, vertices);
  return Math.abs(proj2.alongRouteDistanceMeters - proj1.alongRouteDistanceMeters);
}

module.exports = {
  projectPointToSegment,
  simplifyDouglasPeucker,
  smoothChaikin,
  calculateLineChainage,
  projectPointToLine,
  liveMatchLocation,
  alongRouteDistanceBetween
};
