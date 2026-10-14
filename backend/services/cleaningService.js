const LocationLog = require('../models/LocationLog');
const Trip = require('../models/Trip');
const {
  haversineDistanceMeters,
  calculateImpliedSpeedKmh,
  calculatePercentile
} = require('../utils/geoCalculations');

const CLEANING_VERSION = 'v1.0.0';
const JUMP_SPEED_THRESHOLD_KMH = 120; // Implied speed jump limit
const ACCURACY_THRESHOLD_METERS = 50; // Accuracy limit when present
const MIN_HALT_DURATION_SECONDS = 30; // Continuous stationary duration threshold
const STATIONARY_SPEED_LIMIT_KMH = 1.0; // Stationary if reported speed is 0 or implied speed < 1 km/h

/**
 * Pure calculation engine to process a sequence of pings for a trip.
 * Guaranteed deterministic and idempotent.
 * 
 * @param {Array} rawPings List of raw ping objects
 * @returns {Object} Processed pings, detected halts, and trip summary
 */
function processTripInMemory(rawPings) {
  if (!rawPings || rawPings.length === 0) {
    return {
      cleanedPings: [],
      halts: [],
      summary: {
        totalDistanceKm: 0,
        totalDurationSeconds: 0,
        movingTimeSeconds: 0,
        haltTimeSeconds: 0,
        inRouteHaltTimeSeconds: 0,
        terminusLayoverTimeSeconds: 0,
        avgSpeedKmh: 0,
        avgMovingSpeedKmh: 0,
        percentiles: { p10: 0, p50: 0, p90: 0 },
        qualityCounts: {
          duplicateTimestamps: 0,
          outOfOrder: 0,
          lowAccuracy: 0,
          impossibleJumps: 0,
          usablePings: 0,
          totalPings: 0
        },
        dataQualityScore: 100
      }
    };
  }

  // 1. Check out-of-order in original input stream
  const outOfOrderFlags = new Array(rawPings.length).fill(false);
  for (let i = 1; i < rawPings.length; i++) {
    const prevTime = new Date(rawPings[i - 1].deviceTimestamp).getTime();
    const currTime = new Date(rawPings[i].deviceTimestamp).getTime();
    if (currTime < prevTime) {
      outOfOrderFlags[i] = true;
    }
  }

  // 2. Pair pings with their arrival index and sort chronologically (with secondary sort by sourceRowNumber)
  const indexedPings = rawPings.map((p, idx) => ({
    ping: p,
    arrivalIndex: idx,
    wasOutOfOrder: outOfOrderFlags[idx],
    timestampMs: new Date(p.deviceTimestamp).getTime()
  }));

  indexedPings.sort((a, b) => {
    if (a.timestampMs !== b.timestampMs) {
      return a.timestampMs - b.timestampMs;
    }
    const rowA = a.ping.sourceRowNumber || a.arrivalIndex;
    const rowB = b.ping.sourceRowNumber || b.arrivalIndex;
    return rowA - rowB;
  });

  const tripStartMs = indexedPings[0].timestampMs;
  const tripEndMs = indexedPings[indexedPings.length - 1].timestampMs;
  const totalDurationSeconds = Math.max(0, Math.round((tripEndMs - tripStartMs) / 1000));

  // 3. Process Quality Flags and Derived Fields
  const seenTimestamps = new Set();
  const cleanedPings = [];
  let previousUsable = null;
  let cumulativeDistanceKm = 0;

  let countDuplicates = 0;
  let countOutOfOrder = 0;
  let countLowAccuracy = 0;
  let countImpossibleJumps = 0;
  let countUsable = 0;

  for (let i = 0; i < indexedPings.length; i++) {
    const item = indexedPings[i];
    const raw = item.ping;
    const tMs = item.timestampMs;

    // A. Quality Flag: Duplicate Timestamp (keep first, flag subsequent)
    let isDuplicateTimestamp = false;
    if (seenTimestamps.has(tMs)) {
      isDuplicateTimestamp = true;
      countDuplicates++;
    } else {
      seenTimestamps.add(tMs);
    }

    // B. Quality Flag: Out of order
    const isOutOfOrder = item.wasOutOfOrder;
    if (isOutOfOrder) countOutOfOrder++;

    // C. Quality Flag: Low accuracy
    const hasAccuracy = raw.accuracy !== null && raw.accuracy !== undefined && !isNaN(raw.accuracy);
    const isLowAccuracy = hasAccuracy && raw.accuracy > ACCURACY_THRESHOLD_METERS;
    if (isLowAccuracy) countLowAccuracy++;

    // D. Pre-calculate distance & implied speed from previous usable ping to evaluate impossible jump
    let distMeters = 0;
    let dtSec = 0;
    let impliedSpeedKmh = 0;
    let isImpossibleJump = false;

    if (previousUsable) {
      distMeters = haversineDistanceMeters(
        previousUsable.latitude,
        previousUsable.longitude,
        raw.latitude,
        raw.longitude
      );
      dtSec = Math.max(0, (tMs - previousUsable.timestampMs) / 1000);
      impliedSpeedKmh = calculateImpliedSpeedKmh(distMeters, dtSec);

      // Check impossible jump (> 120 km/h)
      if (dtSec > 0 && impliedSpeedKmh > JUMP_SPEED_THRESHOLD_KMH) {
        isImpossibleJump = true;
        countImpossibleJumps++;
      }
    }

    const isUsable = !isDuplicateTimestamp && !isOutOfOrder && !isLowAccuracy && !isImpossibleJump;
    if (isUsable) countUsable++;

    // Compute derived metrics
    let finalDistMeters = 0;
    let finalImpliedSpeedKmh = 0;
    const elapsedSeconds = Math.max(0, Math.round((tMs - tripStartMs) / 1000));
    const reportedSpeed = typeof raw.speed === 'number' && !isNaN(raw.speed) ? raw.speed : 0;

    if (isUsable && previousUsable) {
      finalDistMeters = distMeters;
      finalImpliedSpeedKmh = impliedSpeedKmh;
      cumulativeDistanceKm += finalDistMeters / 1000;
    }

    // Motion state: stationary when reported speed is zero or implied speed < 1 km/h
    let motionState = 'moving';
    if (reportedSpeed === 0 || finalImpliedSpeedKmh < STATIONARY_SPEED_LIMIT_KMH) {
      motionState = 'stationary';
    }

    const cleanedDoc = {
      _id: raw._id,
      bus: raw.bus,
      route: raw.route,
      trip: raw.trip,
      latitude: raw.latitude,
      longitude: raw.longitude,
      speed: reportedSpeed,
      heading: raw.heading || 0,
      accuracy: raw.accuracy !== undefined ? raw.accuracy : null,
      altitude: raw.altitude !== undefined ? raw.altitude : null,
      deviceTimestamp: new Date(tMs),
      serverReceiveTime: raw.serverReceiveTime || new Date(),
      source: raw.source || 'depot-import',
      rawDepotData: raw.rawDepotData || null,
      sourceRowNumber: raw.sourceRowNumber || null,
      cleaningVersion: CLEANING_VERSION,
      cleanedAt: new Date(),
      flags: {
        duplicateTimestamp: isDuplicateTimestamp,
        outOfOrder: isOutOfOrder,
        lowAccuracy: isLowAccuracy,
        impossibleJump: isImpossibleJump,
        usable: isUsable
      },
      metrics: {
        distanceFromPrevMeters: Math.round(finalDistMeters * 100) / 100,
        impliedSpeedKmh: Math.round(finalImpliedSpeedKmh * 100) / 100,
        cumulativeDistanceKm: Math.round(cumulativeDistanceKm * 1000) / 1000,
        elapsedSeconds,
        motionState
      },
      timestampMs: tMs
    };

    cleanedPings.push(cleanedDoc);

    if (isUsable) {
      previousUsable = {
        latitude: raw.latitude,
        longitude: raw.longitude,
        timestampMs: tMs
      };
    }
  }

  // 4. Halts Detection
  // Halts: continuous stationary periods of at least 30 seconds
  // Process usable pings in chronological order
  const usablePings = cleanedPings.filter(p => p.flags.usable);
  const halts = [];
  let currentHaltPings = [];

  for (let i = 0; i < usablePings.length; i++) {
    const p = usablePings[i];
    if (p.metrics.motionState === 'stationary') {
      currentHaltPings.push(p);
    } else {
      if (currentHaltPings.length > 0) {
        checkAndRecordHalt(currentHaltPings, halts, usablePings[0], usablePings[usablePings.length - 1]);
        currentHaltPings = [];
      }
    }
  }
  // Check trailing halt
  if (currentHaltPings.length > 0) {
    checkAndRecordHalt(currentHaltPings, halts, usablePings[0], usablePings[usablePings.length - 1]);
  }

  function checkAndRecordHalt(stationaryGroup, haltList, firstTripPing, lastTripPing) {
    const firstPing = stationaryGroup[0];
    const lastPing = stationaryGroup[stationaryGroup.length - 1];
    const durationSec = Math.round((lastPing.timestampMs - firstPing.timestampMs) / 1000);

    if (durationSec >= MIN_HALT_DURATION_SECONDS) {
      const avgLat = stationaryGroup.reduce((sum, p) => sum + p.latitude, 0) / stationaryGroup.length;
      const avgLon = stationaryGroup.reduce((sum, p) => sum + p.longitude, 0) / stationaryGroup.length;

      const isStart = firstPing.timestampMs === firstTripPing.timestampMs;
      const isEnd = lastPing.timestampMs === lastTripPing.timestampMs;

      let layoverType = 'in-route';
      if (isStart) layoverType = 'start-layover';
      else if (isEnd) layoverType = 'terminus-layover';

      haltList.push({
        startTime: firstPing.deviceTimestamp,
        endTime: lastPing.deviceTimestamp,
        durationSeconds: durationSec,
        latitude: Math.round(avgLat * 1000000) / 1000000,
        longitude: Math.round(avgLon * 1000000) / 1000000,
        isTerminusLayover: isStart || isEnd,
        layoverType
      });
    }
  }

  // 5. Trip Summary Metrics
  const totalHaltSeconds = halts.reduce((sum, h) => sum + h.durationSeconds, 0);
  const inRouteHaltSeconds = halts
    .filter(h => h.layoverType === 'in-route')
    .reduce((sum, h) => sum + h.durationSeconds, 0);
  const terminusLayoverSeconds = halts
    .filter(h => h.isTerminusLayover)
    .reduce((sum, h) => sum + h.durationSeconds, 0);

  const movingSeconds = Math.max(0, totalDurationSeconds - totalHaltSeconds);

  const avgSpeedKmh = totalDurationSeconds > 0
    ? (cumulativeDistanceKm / (totalDurationSeconds / 3600))
    : 0;

  const avgMovingSpeedKmh = movingSeconds > 0
    ? (cumulativeDistanceKm / (movingSeconds / 3600))
    : 0;

  // Moving speeds for percentiles (reported speeds for usable moving pings)
  const movingSpeeds = usablePings
    .filter(p => p.metrics.motionState === 'moving')
    .map(p => p.speed)
    .sort((a, b) => a - b);

  const p10 = calculatePercentile(movingSpeeds, 10);
  const p50 = calculatePercentile(movingSpeeds, 50);
  const p90 = calculatePercentile(movingSpeeds, 90);

  const totalPings = cleanedPings.length;
  const dataQualityScore = totalPings > 0
    ? Math.round((countUsable / totalPings) * 1000) / 10
    : 100;

  const summary = {
    totalDistanceKm: Math.round(cumulativeDistanceKm * 100) / 100,
    totalDurationSeconds,
    movingTimeSeconds: movingSeconds,
    haltTimeSeconds: totalHaltSeconds,
    inRouteHaltTimeSeconds: inRouteHaltSeconds,
    terminusLayoverTimeSeconds: terminusLayoverSeconds,
    avgSpeedKmh: Math.round(avgSpeedKmh * 100) / 100,
    avgMovingSpeedKmh: Math.round(avgMovingSpeedKmh * 100) / 100,
    percentiles: {
      p10: Math.round(p10 * 10) / 10,
      p50: Math.round(p50 * 10) / 10,
      p90: Math.round(p90 * 10) / 10
    },
    qualityCounts: {
      duplicateTimestamps: countDuplicates,
      outOfOrder: countOutOfOrder,
      lowAccuracy: countLowAccuracy,
      impossibleJumps: countImpossibleJumps,
      usablePings: countUsable,
      totalPings
    },
    dataQualityScore
  };

  return {
    cleanedPings,
    halts,
    summary
  };
}

/**
 * Cleans a trip by ID in the MongoDB database, persisting quality flags and summary.
 * 
 * @param {string} tripId MongoDB Trip ObjectId string
 * @returns {Promise<Object>} Updated trip and summary
 */
async function cleanTripInDatabase(tripId) {
  const trip = await Trip.findById(tripId);
  if (!trip) throw new Error('Trip not found: ' + tripId);

  const pings = await LocationLog.find({ trip: tripId }).sort({ deviceTimestamp: 1, sourceRowNumber: 1 });
  if (!pings || pings.length === 0) {
    console.warn(`[Cleaning Pipeline] No pings found for trip ${tripId}`);
    return null;
  }

  const { cleanedPings, halts, summary } = processTripInMemory(pings);

  // Bulk update pings without mutating raw values
  const bulkOps = cleanedPings.map(p => ({
    updateOne: {
      filter: { _id: p._id },
      update: {
        $set: {
          cleaningVersion: CLEANING_VERSION,
          cleanedAt: new Date(),
          flags: p.flags,
          metrics: p.metrics
        }
      }
    }
  }));

  if (bulkOps.length > 0) {
    await LocationLog.bulkWrite(bulkOps);
  }

  // Update Trip with cleaning metadata, halts, and summary
  trip.cleaningVersion = CLEANING_VERSION;
  trip.cleanedAt = new Date();
  trip.halts = halts;
  trip.summary = summary;
  await trip.save();

  return {
    trip,
    halts,
    summary
  };
}

module.exports = {
  CLEANING_VERSION,
  processTripInMemory,
  cleanTripInDatabase
};
