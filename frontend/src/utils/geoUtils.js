/**
 * Client-side geospatial utilities for Route 1851 snapping, chainage, and distance
 */

export function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Earth's mean radius in meters
  const toRad = deg => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Projects a point P onto a line segment AB.
 */
function projectPointToSegment(p, a, b) {
  const latP = p.latitude, lonP = p.longitude;
  const latA = a.latitude, lonA = a.longitude;
  const latB = b.latitude, lonB = b.longitude;

  const meanLatRad = ((latA + latB) / 2) * (Math.PI / 180);
  const cosLat = Math.cos(meanLatRad);

  const dxAB = (lonB - lonA) * cosLat;
  const dyAB = (latB - latA);
  const segLengthSq = dxAB * dxAB + dyAB * dyAB;

  if (segLengthSq === 0) {
    return {
      point: { latitude: latA, longitude: lonA },
      fraction: 0,
      distanceMeters: haversineDistanceMeters(latP, lonP, latA, lonA)
    };
  }

  const dxAP = (lonP - lonA) * cosLat;
  const dyAP = (latP - latA);

  let t = (dxAP * dxAB + dyAP * dyAB) / segLengthSq;
  t = Math.max(0, Math.min(1, t));

  const nearestLat = latA + t * (latB - latA);
  const nearestLon = lonA + t * (lonB - lonA);

  const distanceMeters = haversineDistanceMeters(latP, lonP, nearestLat, nearestLon);

  return {
    point: { latitude: nearestLat, longitude: nearestLon },
    fraction: t,
    distanceMeters
  };
}

/**
 * Projects point onto a polyline of vertices { latitude, longitude, chainageMeters }.
 */
export function projectPointToPolyline(point, vertices) {
  if (!vertices || vertices.length < 2) {
    return {
      nearestPoint: point,
      alongRouteDistanceMeters: 0,
      crossTrackDistanceMeters: 0,
      nearestSegmentIndex: 0
    };
  }

  let minDistanceMeters = Infinity;
  let bestPoint = { latitude: vertices[0].latitude, longitude: vertices[0].longitude };
  let bestAlongRouteMeters = 0;
  let bestSegmentIdx = 0;

  for (let i = 0; i < vertices.length - 1; i++) {
    const vA = vertices[i];
    const vB = vertices[i + 1];

    const proj = projectPointToSegment(point, vA, vB);

    if (proj.distanceMeters < minDistanceMeters) {
      minDistanceMeters = proj.distanceMeters;
      bestPoint = proj.point;
      bestSegmentIdx = i;

      const segStartChainage = vA.chainageMeters !== undefined ? vA.chainageMeters : 0;
      const segEndChainage = vB.chainageMeters !== undefined ? vB.chainageMeters : segStartChainage;
      bestAlongRouteMeters = segStartChainage + proj.fraction * (segEndChainage - segStartChainage);
    }
  }

  return {
    nearestPoint: bestPoint,
    alongRouteDistanceMeters: Math.round(bestAlongRouteMeters * 10) / 10,
    crossTrackDistanceMeters: Math.round(minDistanceMeters * 10) / 10,
    nearestSegmentIndex: bestSegmentIdx
  };
}

export function formatDistanceKm(meters) {
  if (meters === undefined || meters === null) return '0.0 km';
  return `${(meters / 1000).toFixed(2)} km`;
}
