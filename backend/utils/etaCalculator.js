const { BUS_SPEED_KMH } = require('../config/constants');
const { projectPointToLine } = require('./routeGeometry');

// WP4 Calibrated Adaptive ETA Constants
const TYPICAL_STOP_HALT_SECONDS = 30; // Real trip shows delays come from halts (typical 30s dwell per stop)
const DEFAULT_MOVING_SPEED_KMH = 28.8; // Historical empirical moving speed of Route 1851
const SPEED_ADJUSTMENT_MIN_RATIO = 0.6; // Clamp bounds for live speed adjustment (avoid erratic pings)
const SPEED_ADJUSTMENT_MAX_RATIO = 1.4;
const LIVE_SPEED_DECAY_DISTANCE_METERS = 2500; // Live measured speed weight decays over 2.5 km
const MIN_EFFECTIVE_SPEED_KMH = 10;
const MAX_EFFECTIVE_SPEED_KMH = 60;

/**
 * Calculates straight-line distance using the Haversine formula
 * @param {Object} loc1 - { latitude, longitude }
 * @param {Object} loc2 - { latitude, longitude }
 * @returns {Number} - Distance in kilometers
 */
function getDistanceFromLatLonInKm(loc1, loc2) {
  if (!loc1 || !loc2) return 0;
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(loc2.latitude - loc1.latitude);  
  const dLon = deg2rad(loc2.longitude - loc1.longitude); 
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(deg2rad(loc1.latitude)) * Math.cos(deg2rad(loc2.latitude)) * 
    Math.sin(dLon/2) * Math.sin(dLon/2); 
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  const d = R * c; // Distance in km
  return d;
}

function deg2rad(deg) {
  return deg * (Math.PI/180);
}

/**
 * Calculates estimated time of arrival based on straight-line distance (Placeholder routes)
 * Placeholder routes keep the simple fixed-speed ETA.
 * 
 * @param {Object} currentLocation - { latitude, longitude }
 * @param {Object} targetLocation - { latitude, longitude }
 * @param {Number} speedKmh - Average speed in km/h
 * @returns {Number} - ETA in minutes
 */
function calculateETA(currentLocation, targetLocation, speedKmh = BUS_SPEED_KMH) {
  if (!currentLocation || !targetLocation) return null;
  const distanceKm = getDistanceFromLatLonInKm(currentLocation, targetLocation);
  const hours = distanceKm / speedKmh;
  const minutes = hours * 60;
  return Math.max(1, Math.ceil(minutes)); // Round up to nearest minute
}

/**
 * Splits a route into corridor segments (inter-stop or chainage segments)
 * and computes the real empirical speed profile per segment (typically 28–31 km/h moving),
 * adding typical halt time at stops.
 * 
 * @param {Object} route Route document with geometry and profile
 * @param {Array} confirmedStops Optional array of confirmed Stop documents
 * @returns {Array<Object>} List of route segments with empirical profile and halt times
 */
function getRouteSegments(route, confirmedStops = []) {
  if (!route || !route.geometry || !route.geometry.vertices || route.geometry.vertices.length < 2) {
    return [];
  }

  const vertices = route.geometry.vertices;
  const totalLengthMeters = route.totalLengthMeters || vertices[vertices.length - 1].chainageMeters;
  const bins = route.profile?.bins || [];
  const routeHalts = route.profile?.halts || [];

  // Determine split boundaries along chainage
  let splitPoints = [];

  const validStops = (confirmedStops && confirmedStops.length > 0)
    ? confirmedStops
    : (route.stops && route.stops.length > 0 ? route.stops : []);

  if (validStops.length >= 2) {
    // Sort stops by chainage
    const sortedStops = validStops.map(s => {
      let chainage = s.chainage;
      if (chainage === undefined || chainage === null) {
        const lat = s.location ? s.location.latitude : s.latitude;
        const lon = s.location ? s.location.longitude : s.longitude;
        const match = projectPointToLine({ latitude: lat, longitude: lon }, vertices);
        chainage = match.alongRouteDistanceMeters;
      }
      return {
        name: s.name,
        nameKannada: s.nameKannada || null,
        chainage,
        type: s.type || 'regular',
        stopId: s._id || s.id || null
      };
    }).sort((a, b) => a.chainage - b.chainage);

    // Initial segment from origin if first stop is not at 0
    if (sortedStops[0].chainage > 50) {
      splitPoints.push({
        name: route.startPoint || 'Route Origin',
        chainage: 0,
        type: 'origin'
      });
    }

    sortedStops.forEach(s => splitPoints.push(s));

    // Final segment to terminus if last stop is not at end
    if (sortedStops[sortedStops.length - 1].chainage < totalLengthMeters - 50) {
      splitPoints.push({
        name: route.endPoint || 'Route Terminus',
        chainage: totalLengthMeters,
        type: 'terminus'
      });
    }
  } else {
    // If no confirmed stops yet, divide route into 2 km corridor segments
    const segmentLengthMeters = 2000;
    const numSegments = Math.max(1, Math.ceil(totalLengthMeters / segmentLengthMeters));
    for (let i = 0; i <= numSegments; i++) {
      const c = Math.min(totalLengthMeters, i * segmentLengthMeters);
      splitPoints.push({
        name: i === 0 ? (route.startPoint || 'Origin') : (i === numSegments ? (route.endPoint || 'Terminus') : `Waypoint ${i}`),
        chainage: c,
        type: i === 0 ? 'origin' : (i === numSegments ? 'terminus' : 'waypoint')
      });
    }
  }

  // Build segments between consecutive split points
  const segments = [];
  for (let i = 0; i < splitPoints.length - 1; i++) {
    const from = splitPoints[i];
    const to = splitPoints[i + 1];
    const startMeters = from.chainage;
    const endMeters = to.chainage;
    const distanceMeters = Math.max(0, endMeters - startMeters);
    const distanceKm = Math.round((distanceMeters / 1000) * 100) / 100;

    // Integrate empirical moving time across overlapping profile bins
    let movingTravelHours = 0;
    if (bins.length > 0) {
      for (const bin of bins) {
        if (bin.endChainageMeters > startMeters && bin.startChainageMeters < endMeters) {
          const overlapStart = Math.max(bin.startChainageMeters, startMeters);
          const overlapEnd = Math.min(bin.endChainageMeters, endMeters);
          const overlapMeters = Math.max(0, overlapEnd - overlapStart);
          const binSpeed = Math.max(5, bin.medianSpeedKmh || DEFAULT_MOVING_SPEED_KMH);
          movingTravelHours += (overlapMeters / 1000) / binSpeed;
        }
      }
    } else {
      movingTravelHours = (distanceMeters / 1000) / DEFAULT_MOVING_SPEED_KMH;
    }

    const baselineMovingSeconds = Math.max(1, Math.round(movingTravelHours * 3600));
    const baselineSpeedKmh = distanceKm > 0
      ? Math.round(((distanceKm / (baselineMovingSeconds / 3600))) * 10) / 10
      : DEFAULT_MOVING_SPEED_KMH;

    // Typical halt time at intermediate stops (30 seconds dwell)
    // No dwell added at the very end of route terminus
    const isTerminus = to.type === 'terminus' || i === splitPoints.length - 2;
    const typicalHaltSeconds = isTerminus ? 0 : TYPICAL_STOP_HALT_SECONDS;

    // In-route empirical traffic/signal halts in this segment
    let inRouteHaltsCount = 0;
    let inRouteHaltsDurationSec = 0;
    for (const h of routeHalts) {
      if (h.chainageMeters > startMeters && h.chainageMeters <= endMeters) {
        inRouteHaltsCount++;
        inRouteHaltsDurationSec += (h.avgDurationSeconds || 0);
      }
    }

    const totalSegmentSeconds = baselineMovingSeconds + typicalHaltSeconds + inRouteHaltsDurationSec;

    segments.push({
      segmentIndex: i,
      fromName: from.name,
      toName: to.name,
      fromStopId: from.stopId || null,
      toStopId: to.stopId || null,
      startChainageMeters: Math.round(startMeters * 10) / 10,
      endChainageMeters: Math.round(endMeters * 10) / 10,
      distanceMeters: Math.round(distanceMeters * 10) / 10,
      distanceKm,
      baselineSpeedKmh, // Typically 28–31 km/h moving speed
      typicalMovingSeconds: baselineMovingSeconds,
      typicalHaltSeconds, // 30s dwell at intermediate stops
      inRouteHaltsCount,
      inRouteHaltsDurationSec,
      totalSegmentSeconds,
      totalSegmentMinutes: Math.round((totalSegmentSeconds / 60) * 10) / 10
    });
  }

  return segments;
}

/**
 * WP4 Calibrated, Adaptive ETA Engine
 * 
 * Delays come from halts, not slow driving.
 * 1. Splits route into segments.
 * 2. Uses the real speed profile per segment (typically 28–31 km/h moving).
 * 3. Adds typical halt time at stops (30s dwell per stop) + empirical in-route traffic halts.
 * 4. Adjusts live using the bus’s recent measured speed.
 * 5. Placeholder routes keep the simple fixed-speed ETA.
 * 6. Honest labelling: Call this a calibrated, adaptive ETA. It isn’t a trained ML model, and one trip can’t support that.
 * 7. Keeps the same function interface as the placeholder so it can still be swapped later.
 * 
 * @param {Object} route Route document with profile and geometry
 * @param {Object} busLocation { latitude, longitude, speed }
 * @param {Object} targetStop Stop document { location: { latitude, longitude }, chainage }
 * @param {Object} [options] Optional settings { recentSpeedKmh, confirmedStops, typicalStopHaltSeconds }
 * @returns {Object} Comprehensive calibrated adaptive ETA object
 */
function calculateAdaptiveETA(route, busLocation, targetStop, options = {}) {
  // 1. Placeholder Routes & Fallback Handling
  if (
    !route ||
    route.dataSource !== 'real-depot' ||
    !route.profile ||
    !route.profile.bins ||
    route.profile.bins.length === 0 ||
    !route.geometry ||
    !route.geometry.vertices ||
    route.geometry.vertices.length < 2 ||
    !targetStop
  ) {
    const fallbackTarget = targetStop ? (targetStop.location || targetStop) : null;
    const fallbackMinutes = calculateETA(busLocation, fallbackTarget);
    const distKm = (busLocation && fallbackTarget)
      ? Math.round(getDistanceFromLatLonInKm(busLocation, fallbackTarget) * 100) / 100
      : null;

    return {
      etaMinutes: fallbackMinutes,
      engine: 'placeholder-fixed-speed',
      engineName: 'Placeholder Fixed-Speed ETA',
      basis: 'placeholder-speed (demo or unprofiled route)',
      sampleCount: 0,
      lowConfidence: true,
      isFallback: true,
      isAdaptive: false,
      distanceRemainingKm: distKm,
      movingTimeMinutes: fallbackMinutes,
      haltTimeMinutes: 0,
      honestLabelling: 'Simple fixed-speed demonstration ETA (25 km/h)'
    };
  }

  const stopLat = targetStop.location ? targetStop.location.latitude : targetStop.latitude;
  const stopLon = targetStop.location ? targetStop.location.longitude : targetStop.longitude;
  const targetStopLoc = { latitude: stopLat, longitude: stopLon };

  // Match bus location to route polyline
  const busMatch = projectPointToLine(busLocation, route.geometry.vertices);

  // If bus is off-route (> 100m), fall back with honest notice
  if (busMatch.isOffRoute) {
    const fallbackMinutes = calculateETA(busLocation, targetStopLoc);
    const distKm = Math.round(getDistanceFromLatLonInKm(busLocation, targetStopLoc) * 100) / 100;

    return {
      etaMinutes: fallbackMinutes,
      engine: 'placeholder-fixed-speed',
      engineName: 'Placeholder Fixed-Speed ETA',
      basis: 'fallback-off-route (bus > 100m from route line)',
      sampleCount: route.profile.tripsUsed?.length || 1,
      lowConfidence: true,
      isFallback: true,
      isAdaptive: false,
      distanceRemainingKm: distKm,
      movingTimeMinutes: fallbackMinutes,
      haltTimeMinutes: 0,
      honestLabelling: 'Off-route fallback: Straight-line fixed-speed calculation (bus > 100m from route line)'
    };
  }

  // Get target stop chainage
  let stopChainage = targetStop.chainage;
  if (stopChainage === undefined || stopChainage === null) {
    const stopMatch = projectPointToLine(targetStopLoc, route.geometry.vertices);
    stopChainage = stopMatch.alongRouteDistanceMeters;
  }

  const busChainage = busMatch.alongRouteDistanceMeters;

  // If target stop is behind the bus
  if (stopChainage < busChainage) {
    return {
      etaMinutes: 0,
      engine: 'calibrated-adaptive',
      engineName: 'Calibrated, adaptive ETA',
      basis: 'stop-passed (target stop is behind current bus location)',
      sampleCount: route.profile.tripsUsed?.length || 1,
      lowConfidence: false,
      isFallback: false,
      isAdaptive: true,
      distanceRemainingKm: 0,
      movingTimeMinutes: 0,
      movingTimeSeconds: 0,
      haltTimeMinutes: 0,
      totalHaltSeconds: 0,
      stopHaltCount: 0,
      stopHaltDurationSec: 0,
      aheadHaltsCount: 0,
      aheadHaltsDurationSec: 0,
      honestLabelling: 'Calibrated, adaptive ETA. Target stop has already been passed by the vehicle.'
    };
  }

  const distanceRemainingMeters = stopChainage - busChainage;
  const distanceRemainingKm = Math.round((distanceRemainingMeters / 1000) * 100) / 100;

  // 2. Add typical halt time at intermediate stops
  // Analysis shows delays come from halts, not slow driving.
  const confirmedStops = options.confirmedStops || (route.stops && route.stops.length > 0 ? route.stops : []);
  const typicalStopHaltSec = options.typicalStopHaltSeconds !== undefined
    ? Number(options.typicalStopHaltSeconds)
    : TYPICAL_STOP_HALT_SECONDS;

  let intermediateStops = [];
  if (Array.isArray(confirmedStops) && confirmedStops.length > 0) {
    intermediateStops = confirmedStops.filter(s => {
      let c = s.chainage;
      if (c === undefined || c === null) {
        const lat = s.location ? s.location.latitude : s.latitude;
        const lon = s.location ? s.location.longitude : s.longitude;
        const match = projectPointToLine({ latitude: lat, longitude: lon }, route.geometry.vertices);
        c = match.alongRouteDistanceMeters;
      }
      // Intermediate stop lies strictly ahead of bus and before target stop
      // Buffer of 30m ensures bus doesn't re-halt at a stop it just pulled away from
      return c > (busChainage + 30) && c < (stopChainage - 30);
    });
  }

  const stopHaltCount = intermediateStops.length;
  const stopHaltDurationSec = stopHaltCount * typicalStopHaltSec;

  // 3. Add empirical in-route traffic/signal halts (e.g. Halt #2 at 14.36km, 340s)
  let aheadHaltsDurationSec = 0;
  let aheadHaltsCount = 0;
  if (route.profile.halts && Array.isArray(route.profile.halts)) {
    for (const h of route.profile.halts) {
      if (h.chainageMeters > busChainage && h.chainageMeters < stopChainage) {
        aheadHaltsDurationSec += (h.avgDurationSeconds || 0);
        aheadHaltsCount++;
      }
    }
  }

  const totalHaltSeconds = stopHaltDurationSec + aheadHaltsDurationSec;

  // 4. Real Speed Profile per Segment & Live Speed Adjustment
  // Extract recent measured speed from options or busLocation.speed
  let recentSpeedKmh = null;
  if (options.recentSpeedKmh !== undefined && options.recentSpeedKmh !== null && !isNaN(Number(options.recentSpeedKmh))) {
    recentSpeedKmh = Number(options.recentSpeedKmh);
  } else if (busLocation.speed !== undefined && busLocation.speed !== null && !isNaN(Number(busLocation.speed))) {
    recentSpeedKmh = Number(busLocation.speed);
  }

  // Calculate baseline moving speed across remaining corridor
  let baselineTravelHours = 0;
  for (const bin of route.profile.bins) {
    if (bin.endChainageMeters > busChainage && bin.startChainageMeters < stopChainage) {
      const overlapStart = Math.max(bin.startChainageMeters, busChainage);
      const overlapEnd = Math.min(bin.endChainageMeters, stopChainage);
      const overlapMeters = Math.max(0, overlapEnd - overlapStart);
      const binSpeedKmh = Math.max(5, bin.medianSpeedKmh || DEFAULT_MOVING_SPEED_KMH);
      baselineTravelHours += (overlapMeters / 1000) / binSpeedKmh;
    }
  }

  const baselineSpeedKmh = distanceRemainingKm > 0
    ? Math.round(((distanceRemainingKm / (baselineTravelHours || 1/3600))) * 10) / 10
    : DEFAULT_MOVING_SPEED_KMH;

  // Compute live speed ratio and adaptive moving traversal time
  let liveSpeedRatio = null;
  let liveStatus = 'baseline-profile-only';
  let adaptiveTravelHours = 0;

  if (recentSpeedKmh !== null && recentSpeedKmh >= 0) {
    if (recentSpeedKmh >= 5) {
      // Vehicle in motion: compare recent measured speed against baseline moving profile
      const rawRatio = recentSpeedKmh / Math.max(10, baselineSpeedKmh);
      liveSpeedRatio = Math.max(SPEED_ADJUSTMENT_MIN_RATIO, Math.min(SPEED_ADJUSTMENT_MAX_RATIO, rawRatio));

      if (liveSpeedRatio > 1.05) {
        liveStatus = 'moving-faster-than-baseline';
      } else if (liveSpeedRatio < 0.95) {
        liveStatus = 'moving-congested';
      } else {
        liveStatus = 'moving-nominal';
      }

      // Sum moving time bin-by-bin with distance-weighted decay of live speed adjustment
      for (const bin of route.profile.bins) {
        if (bin.endChainageMeters > busChainage && bin.startChainageMeters < stopChainage) {
          const overlapStart = Math.max(bin.startChainageMeters, busChainage);
          const overlapEnd = Math.min(bin.endChainageMeters, stopChainage);
          const overlapMeters = Math.max(0, overlapEnd - overlapStart);

          const binBaseSpeed = Math.max(5, bin.medianSpeedKmh || DEFAULT_MOVING_SPEED_KMH);
          const distFromBus = Math.max(0, overlapStart - busChainage);

          // Live telemetry has high weight on immediate next segment, decaying toward profile over distance
          const liveWeight = Math.exp(-distFromBus / LIVE_SPEED_DECAY_DISTANCE_METERS);
          const adjustedSpeed = liveWeight * (binBaseSpeed * liveSpeedRatio) + (1 - liveWeight) * binBaseSpeed;
          const effectiveSpeed = Math.max(MIN_EFFECTIVE_SPEED_KMH, Math.min(MAX_EFFECTIVE_SPEED_KMH, adjustedSpeed));

          adaptiveTravelHours += (overlapMeters / 1000) / effectiveSpeed;
        }
      }
    } else {
      // Vehicle stationary (recentSpeed < 5 km/h): bus is halted at stop or in queue
      liveStatus = 'stationary-halt';
      liveSpeedRatio = 0;
      adaptiveTravelHours = baselineTravelHours;
    }
  } else {
    // No live speed measured: use pure empirical baseline profile
    adaptiveTravelHours = baselineTravelHours;
  }

  const totalMovingSeconds = Math.round(adaptiveTravelHours * 3600);
  const totalSeconds = totalMovingSeconds + totalHaltSeconds;
  const etaMinutes = Math.max(1, Math.ceil(totalSeconds / 60));

  const sampleCount = route.profile.tripsUsed?.length || 1;
  const lowConfidence = sampleCount < 3;

  // Segment breakdown ahead
  const allRouteSegments = getRouteSegments(route, confirmedStops);
  const traversedSegments = allRouteSegments.filter(
    seg => seg.endChainageMeters > busChainage && seg.startChainageMeters < stopChainage
  );

  return {
    etaMinutes,
    engine: 'calibrated-adaptive',
    engineName: 'Calibrated, adaptive ETA',
    basis: `Calibrated, adaptive ETA based on ${sampleCount} recorded trip(s) (empirical segment speeds 28–31 km/h + stop halts + live speed adjustment; not a trained ML model)`,
    sampleCount,
    lowConfidence,
    isFallback: false,
    isAdaptive: true,
    distanceRemainingKm,
    movingTimeMinutes: Math.round((totalMovingSeconds / 60) * 10) / 10,
    movingTimeSeconds: totalMovingSeconds,
    haltTimeMinutes: Math.round((totalHaltSeconds / 60) * 10) / 10,
    totalHaltSeconds,
    stopHaltCount,
    stopHaltDurationSec,
    aheadHaltsCount,
    aheadHaltsDurationSec,
    liveSpeedAdjustment: {
      applied: Boolean(recentSpeedKmh !== null && recentSpeedKmh !== undefined),
      measuredSpeedKmh: recentSpeedKmh !== null ? Math.round(recentSpeedKmh * 10) / 10 : null,
      baselineSpeedKmh,
      speedRatio: liveSpeedRatio !== null ? Math.round(liveSpeedRatio * 100) / 100 : null,
      status: liveStatus
    },
    segments: traversedSegments,
    honestLabelling: 'Calibrated, adaptive ETA. It isn’t a trained ML model, and one trip can’t support that. Delays come from halts, not slow driving.'
  };
}

// Keep the same function interface as the placeholder so it can still be swapped later.
exports.calculateETA = calculateETA;
exports.calculateProfileETA = calculateAdaptiveETA;
exports.calculateAdaptiveETA = calculateAdaptiveETA;
exports.getRouteSegments = getRouteSegments;
exports.getDistanceFromLatLonInKm = getDistanceFromLatLonInKm;
exports.deg2rad = deg2rad;
exports.TYPICAL_STOP_HALT_SECONDS = TYPICAL_STOP_HALT_SECONDS;
exports.DEFAULT_MOVING_SPEED_KMH = DEFAULT_MOVING_SPEED_KMH;
