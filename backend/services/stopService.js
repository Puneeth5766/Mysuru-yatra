const Route = require('../models/Route');
const Stop = require('../models/Stop');
const { projectPointToLine } = require('../utils/routeGeometry');
const { haversineDistanceMeters } = require('../utils/geoCalculations');

const MAX_SNAP_DISTANCE_METERS = 50; // Max allowable distance from route line
const MIN_STOP_SPACING_METERS = 100; // Minimum distance between consecutive stops

// In-memory cache for OpenStreetMap Overpass candidate stops (24h TTL)
let osmCache = {
  routeId: null,
  timestamp: 0,
  candidates: []
};
const OSM_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Validates and snaps a proposed stop to the route line.
 */
function validateAndSnapStop(route, rawLat, rawLon, existingStops = [], currentStopId = null) {
  if (!route.geometry || !route.geometry.vertices || route.geometry.vertices.length < 2) {
    throw new Error('Route geometry is not built yet. Run route geometry builder first.');
  }

  const match = projectPointToLine({ latitude: rawLat, longitude: rawLon }, route.geometry.vertices);

  if (match.crossTrackDistanceMeters > MAX_SNAP_DISTANCE_METERS) {
    throw new Error(
      `Stop location is ${match.crossTrackDistanceMeters.toFixed(1)}m from route line, exceeding the allowable ${MAX_SNAP_DISTANCE_METERS}m limit.`
    );
  }

  // Check minimum spacing against other stops on this route
  for (const s of existingStops) {
    if (currentStopId && s._id && s._id.toString() === currentStopId.toString()) continue;
    const spacing = Math.abs(s.chainage - match.alongRouteDistanceMeters);
    if (spacing < MIN_STOP_SPACING_METERS) {
      throw new Error(
        `Stop is too close to existing stop "${s.name}" (${spacing.toFixed(1)}m apart, minimum allowed is ${MIN_STOP_SPACING_METERS}m).`
      );
    }
  }

  return {
    snappedLocation: match.nearestPoint,
    chainage: match.alongRouteDistanceMeters,
    snapDistanceMeters: match.crossTrackDistanceMeters
  };
}

/**
 * Creates a new stop after snapping to route line and checking constraints.
 */
async function createStop(routeId, data, adminUsername = 'admin') {
  const route = await Route.findById(routeId);
  if (!route) throw new Error('Route not found: ' + routeId);

  const existingStops = await Stop.find({ route: routeId });

  // Name uniqueness check
  const trimmedName = data.name.trim();
  const duplicateName = existingStops.find(s => s.name.toLowerCase() === trimmedName.toLowerCase());
  if (duplicateName) {
    throw new Error(`A stop named "${trimmedName}" already exists on this route.`);
  }

  const { snappedLocation, chainage, snapDistanceMeters } = validateAndSnapStop(
    route,
    parseFloat(data.latitude),
    parseFloat(data.longitude),
    existingStops
  );

  const stop = await Stop.create({
    route: route._id,
    name: trimmedName,
    nameKannada: data.nameKannada ? data.nameKannada.trim() : null,
    location: snappedLocation,
    chainage,
    snapDistanceMeters,
    type: data.type || 'regular',
    confirmed: Boolean(data.confirmed),
    createdBy: adminUsername,
    source: data.source || 'manual'
  });

  await syncRouteStops(route);

  return stop;
}

/**
 * Updates an existing stop.
 */
async function updateStop(stopId, data) {
  const stop = await Stop.findById(stopId);
  if (!stop) throw new Error('Stop not found: ' + stopId);

  const route = await Route.findById(stop.route);
  if (!route) throw new Error('Route not found for stop: ' + stop.route);

  const existingStops = await Stop.find({ route: stop.route });

  if (data.name) {
    const trimmedName = data.name.trim();
    const duplicateName = existingStops.find(
      s => s._id.toString() !== stop._id.toString() && s.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateName) {
      throw new Error(`A stop named "${trimmedName}" already exists on this route.`);
    }
    stop.name = trimmedName;
  }

  if (data.nameKannada !== undefined) {
    stop.nameKannada = data.nameKannada ? data.nameKannada.trim() : null;
  }

  if (data.type) stop.type = data.type;
  if (data.confirmed !== undefined) stop.confirmed = Boolean(data.confirmed);

  // If coordinates moved, re-snap and validate
  if (data.latitude !== undefined && data.longitude !== undefined) {
    const { snappedLocation, chainage, snapDistanceMeters } = validateAndSnapStop(
      route,
      parseFloat(data.latitude),
      parseFloat(data.longitude),
      existingStops,
      stop._id
    );
    stop.location = snappedLocation;
    stop.chainage = chainage;
    stop.snapDistanceMeters = snapDistanceMeters;
  }

  await stop.save();
  await syncRouteStops(route);

  return stop;
}

/**
 * Deletes a stop.
 */
async function deleteStop(stopId) {
  const stop = await Stop.findByIdAndDelete(stopId);
  if (!stop) throw new Error('Stop not found: ' + stopId);

  const route = await Route.findById(stop.route);
  if (route) {
    await syncRouteStops(route);
  }
  return stop;
}

/**
 * Synchronizes confirmed stops into the route's embedded stop list and updates stopsPending.
 */
async function syncRouteStops(routeOrId) {
  const routeId = routeOrId && routeOrId._id ? routeOrId._id : routeOrId;
  const targetRoute = await Route.findById(routeId);
  if (!targetRoute) return;

  const confirmedStops = await Stop.find({ route: targetRoute._id, confirmed: true }).sort({ chainage: 1 });

  targetRoute.stops = confirmedStops.map(s => ({
    name: s.name,
    latitude: s.location.latitude,
    longitude: s.location.longitude
  }));

  // Route requires at least 2 confirmed stops to be ready
  targetRoute.stopsPending = confirmedStops.length < 2;
  await targetRoute.save();
}

/**
 * Bulk imports stops from CSV with dry-run support.
 */
async function bulkImportStopsCSV(routeId, csvText, dryRun = true, adminUsername = 'admin') {
  const route = await Route.findById(routeId);
  if (!route) throw new Error('Route not found: ' + routeId);

  const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length < 2) {
    throw new Error('CSV text must contain a header row and at least one data row.');
  }

  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const rows = lines.slice(1);

  const existingStops = await Stop.find({ route: routeId });
  const simulatedStopList = [...existingStops];

  const results = [];
  let validCount = 0;
  let errorCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const rowIdx = i + 1;
    const cols = rows[i].split(',').map(c => c.trim());
    const rowObj = {};
    headers.forEach((h, idx) => { rowObj[h] = cols[idx] !== undefined ? cols[idx] : ''; });

    const name = rowObj.name;
    const nameKannada = rowObj.namekannada || rowObj['name_kannada'] || null;
    const lat = parseFloat(rowObj.latitude || rowObj.lat);
    const lon = parseFloat(rowObj.longitude || rowObj.lon || rowObj.lng);
    const type = rowObj.type === 'terminus' ? 'terminus' : 'regular';
    const confirmed = rowObj.confirmed === 'true' || rowObj.confirmed === '1';

    const rowResult = {
      row: rowIdx,
      name,
      latitude: lat,
      longitude: lon,
      errors: []
    };

    if (!name) {
      rowResult.errors.push('Missing stop name');
    }

    if (isNaN(lat) || isNaN(lon)) {
      rowResult.errors.push('Invalid numeric coordinates');
    }

    // Name uniqueness check against existing and simulated stops
    if (name && simulatedStopList.some(s => s.name.toLowerCase() === name.toLowerCase())) {
      rowResult.errors.push(`Stop name "${name}" is duplicate within this route`);
    }

    if (rowResult.errors.length === 0) {
      try {
        const snap = validateAndSnapStop(route, lat, lon, simulatedStopList);
        rowResult.snappedLocation = snap.snappedLocation;
        rowResult.chainage = snap.chainage;
        rowResult.snapDistanceMeters = snap.snapDistanceMeters;

        // Add to simulated list to ensure subsequent CSV rows don't violate spacing with this row
        simulatedStopList.push({
          name,
          chainage: snap.chainage,
          location: snap.snappedLocation
        });
        validCount++;
      } catch (err) {
        rowResult.errors.push(err.message);
        errorCount++;
      }
    } else {
      errorCount++;
    }

    results.push(rowResult);
  }

  // If not dry-run and no fatal errors, insert valid stops
  let savedStops = [];
  if (!dryRun) {
    const validRows = results.filter(r => r.errors.length === 0);
    for (const r of validRows) {
      const stop = await Stop.create({
        route: route._id,
        name: r.name,
        nameKannada: r.nameKannada,
        location: r.snappedLocation,
        chainage: r.chainage,
        snapDistanceMeters: r.snapDistanceMeters,
        type: r.type,
        confirmed: r.confirmed,
        createdBy: adminUsername,
        source: 'csv-import'
      });
      savedStops.push(stop);
    }
    await syncRouteStops(route);
  }

  return {
    dryRun,
    totalRows: rows.length,
    validCount,
    errorCount,
    savedCount: savedStops.length,
    rows: results
  };
}

/**
 * Returns candidate stop suggestions from (a) in-route halts and (b) Overpass OSM bus stops.
 */
async function getCandidateStops(routeId) {
  const route = await Route.findById(routeId);
  if (!route) throw new Error('Route not found: ' + routeId);

  const candidates = [];

  // (a) Suggestions from recorded in-route halts
  if (route.profile && route.profile.halts && route.profile.halts.length > 0) {
    route.profile.halts.forEach((h, idx) => {
      candidates.push({
        source: 'depot-halt',
        suggestedName: `Suggested Stop (Halt at ${(h.chainageMeters / 1000).toFixed(2)} km)`,
        chainage: h.chainageMeters,
        durationSeconds: h.avgDurationSeconds,
        durationFormatted: `${(h.avgDurationSeconds / 60).toFixed(1)} min`,
        sampleTrips: h.sampleCount,
        latitude: h.latitude,
        longitude: h.longitude,
        reason: `Vehicle halted here for ${(h.avgDurationSeconds / 60).toFixed(1)} min across recorded trips`
      });
    });
  }

  // (b) OpenStreetMap Overpass API Bus Stops (with 24h cache and polite rate limit)
  let osmStatus = 'OSM Overpass queried';
  const now = Date.now();

  if (osmCache.routeId === routeId.toString() && (now - osmCache.timestamp < OSM_CACHE_TTL_MS)) {
    candidates.push(...osmCache.candidates);
    osmStatus = 'Loaded from local 24h cache';
  } else if (route.geometry && route.geometry.coordinates && route.geometry.coordinates.length > 0) {
    try {
      const lats = route.geometry.coordinates.map(c => c[1]);
      const lons = route.geometry.coordinates.map(c => c[0]);
      const minLat = Math.min(...lats) - 0.005;
      const maxLat = Math.max(...lats) + 0.005;
      const minLon = Math.min(...lons) - 0.005;
      const maxLon = Math.max(...lons) + 0.005;

      const overpassQuery = `[out:json][timeout:5];node["highway"="bus_stop"](${minLat},${minLon},${maxLat},${maxLon});out body;`;
      const overpassUrl = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(overpassQuery)}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000); // 4s strict timeout

      const res = await fetch(overpassUrl, {
        headers: {
          'User-Agent': 'MysoreYatra-TransitResearch/1.0 (academic-transit-research; contact: puneeth@example.com)'
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const osmData = await res.json();
        const osmCandidates = [];

        if (osmData && Array.isArray(osmData.elements)) {
          for (const el of osmData.elements) {
            const match = projectPointToLine({ latitude: el.lat, longitude: el.lon }, route.geometry.vertices);
            // Include only OSM stops within 150m of route line
            if (match.crossTrackDistanceMeters <= 150) {
              const name = el.tags?.name || el.tags?.['name:en'] || 'Unnamed OSM Bus Stop';
              const nameKn = el.tags?.['name:kn'] || null;

              osmCandidates.push({
                source: 'osm-overpass',
                suggestedName: name,
                nameKannada: nameKn,
                chainage: match.alongRouteDistanceMeters,
                snapDistanceMeters: match.crossTrackDistanceMeters,
                latitude: el.lat,
                longitude: el.lon,
                reason: `Public OpenStreetMap bus stop tag within ${match.crossTrackDistanceMeters.toFixed(0)}m of route line`
              });
            }
          }
        }

        osmCache = {
          routeId: routeId.toString(),
          timestamp: now,
          candidates: osmCandidates
        };
        candidates.push(...osmCandidates);
      } else {
        osmStatus = `Overpass returned status ${res.status}; showing recorded halts only`;
      }
    } catch (osmErr) {
      osmStatus = 'Overpass API offline or timed out; returned recorded depot halts only';
    }
  }

  // Sort candidates by along-route chainage
  candidates.sort((a, b) => a.chainage - b.chainage);

  return {
    routeId,
    osmStatus,
    candidateCount: candidates.length,
    candidates
  };
}

module.exports = {
  MAX_SNAP_DISTANCE_METERS,
  MIN_STOP_SPACING_METERS,
  validateAndSnapStop,
  createStop,
  updateStop,
  deleteStop,
  bulkImportStopsCSV,
  getCandidateStops,
  syncRouteStops
};
