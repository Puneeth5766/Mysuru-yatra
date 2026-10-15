const Route = require('../models/Route');
const Stop = require('../models/Stop');
const Bus = require('../models/Bus');
const Booking = require('../models/Booking');
const { haversineDistanceMeters } = require('../utils/geoCalculations');
const { calculateETA, calculateProfileETA } = require('../utils/etaCalculator');
const { projectPointToLine } = require('../utils/routeGeometry');

// Mysuru landmark translations fallback dictionary
const MYSORE_KANNADA_DICT = {
  'mysore palace': 'ಮೈಸೂರು ಅರಮನೆ',
  'city bus stand': 'ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'city bus stand (cbs)': 'ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'mysore railway station': 'ಮೈಸೂರು ರೈಲ್ವೆ ನಿಲ್ದಾಣ',
  'exhibition grounds': 'ದಸರಾ ವಸ್ತುಪ್ರದರ್ಶನ ಮೈದಾನ',
  'mysore zoo': 'ಶ್ರೀ ಚಾಮರಾಜೇಂದ್ರ ಮೃಗಾಲಯ',
  'chamundi foothills': 'ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ತಪ್ಪಲು',
  'chamundi hill temple': 'ಶ್ರೀ ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಾಲಯ',
  'yadavagiri industrial area': 'ಯಾದವಗಿರಿ ಕೈಗಾರಿಕಾ ಪ್ರದೇಶ',
  'hebbal industrial estate': 'ಹೆಬ್ಬಾಳ ಇಂಡಸ್ಟ್ರಿಯಲ್ ಎಸ್ಟೇಟ್',
  'infosys campus': 'ಇನ್ಫೋಸಿಸ್ ಕ್ಯಾಂಪಸ್',
  'infosys campus gate 1': 'ಇನ್ಫೋಸಿಸ್ ಕ್ಯಾಂಪಸ್ ಗೇಟ್ 1',
  'suburban bus stand': 'ಸುಬರ್ಬನ್ ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ ಬಸ್ ನಿಲ್ದಾಣ',
  'kuvempunagar': 'ಕುವೆಂಪುನಗರ ಕಾಂಪ್ಲೆಕ್ಸ್',
  'gokulam': 'ಗೋಕುಲಂ',
  'ramaswamy circle': 'ರಾಮಸ್ವಾಮಿ ವೃತ್ತ',
  'kr circle': 'ಕೆ.ಆರ್. ವೃತ್ತ',
  'hardinge circle': 'ಜಯಚಾಮರಾಜೇಂದ್ರ ವೃತ್ತ (ಹಾರ್ಡಿಂಜ್ ವೃತ್ತ)',
  'ballal circle': 'ಬಲ್ಲಾಳ್ ವೃತ್ತ'
};

function getKannadaName(englishName, existingKn) {
  if (existingKn && existingKn.trim()) return existingKn.trim();
  const lower = (englishName || '').toLowerCase().trim();
  if (MYSORE_KANNADA_DICT[lower]) return MYSORE_KANNADA_DICT[lower];
  for (const [key, val] of Object.entries(MYSORE_KANNADA_DICT)) {
    if (lower.includes(key)) return val;
  }
  return null;
}

/**
 * Helper: Collect all available stops across both Stop collection and Route.stops
 */
async function getAllUnifiedStops() {
  const routes = await Route.find();
  const confirmedStops = await Stop.find({ confirmed: true }).populate('route', 'name displayName dataSource');
  
  const stopMap = new Map();

  // 1. Add confirmed stops
  for (const cs of confirmedStops) {
    const key = `${cs.name.toLowerCase().trim()}_${cs.location.latitude.toFixed(4)}_${cs.location.longitude.toFixed(4)}`;
    const kn = getKannadaName(cs.name, cs.nameKannada);
    const rInfo = cs.route ? {
      id: cs.route._id,
      name: cs.route.displayName || cs.route.name,
      dataSource: cs.route.dataSource
    } : null;

    if (!stopMap.has(key)) {
      stopMap.set(key, {
        id: cs._id,
        name: cs.name,
        nameKannada: kn,
        location: { latitude: cs.location.latitude, longitude: cs.location.longitude },
        chainage: cs.chainage,
        type: cs.type,
        routes: rInfo ? [rInfo] : [],
        isConfirmedDoc: true
      });
    } else {
      const existing = stopMap.get(key);
      if (rInfo && !existing.routes.some(r => r.id.toString() === rInfo.id.toString())) {
        existing.routes.push(rInfo);
      }
    }
  }

  // 2. Add embedded stops from demo routes if not already added
  for (const r of routes) {
    if (r.stops && r.stops.length > 0) {
      for (const s of r.stops) {
        const lat = s.latitude;
        const lon = s.longitude;
        const key = `${s.name.toLowerCase().trim()}_${lat.toFixed(4)}_${lon.toFixed(4)}`;
        const kn = getKannadaName(s.name, s.nameKannada);
        const rInfo = {
          id: r._id,
          name: r.displayName || r.name,
          dataSource: r.dataSource
        };

        if (!stopMap.has(key)) {
          stopMap.set(key, {
            id: s._id,
            name: s.name,
            nameKannada: kn,
            location: { latitude: lat, longitude: lon },
            chainage: 0,
            type: 'regular',
            routes: [rInfo],
            isConfirmedDoc: false
          });
        } else {
          const existing = stopMap.get(key);
          if (!existing.routes.some(er => er.id.toString() === rInfo.id.toString())) {
            existing.routes.push(rInfo);
          }
        }
      }
    }
  }

  return Array.from(stopMap.values());
}

/**
 * Public: Find nearest stops to passenger location
 * GET /api/public/stops/nearest?latitude=12.3086&longitude=76.6531&limit=5
 */
async function getNearestStops(req, res) {
  try {
    const lat = parseFloat(req.query.latitude);
    const lon = parseFloat(req.query.longitude);
    const limit = Math.min(20, Math.max(1, parseInt(req.query.limit) || 5));

    if (isNaN(lat) || isNaN(lon)) {
      return res.status(400).json({ message: 'Valid latitude and longitude query parameters are required.' });
    }

    const allStops = await getAllUnifiedStops();

    const stopsWithDistance = allStops.map(stop => {
      const distanceMeters = Math.round(haversineDistanceMeters(
        { latitude: lat, longitude: lon },
        stop.location
      ));
      // Average human walking speed ~4.5 km/h = 75 meters / minute
      const walkingMinutes = Math.max(1, Math.round(distanceMeters / 75));

      return {
        ...stop,
        distanceMeters,
        distanceKm: Math.round((distanceMeters / 1000) * 100) / 100,
        walkingMinutes
      };
    });

    stopsWithDistance.sort((a, b) => a.distanceMeters - b.distanceMeters);
    const nearestStops = stopsWithDistance.slice(0, limit);

    res.status(200).json({
      passengerLocation: { latitude: lat, longitude: lon },
      count: nearestStops.length,
      nearestStops
    });
  } catch (error) {
    res.status(500).json({ message: 'Error calculating nearest stops', error: error.message });
  }
}

/**
 * Public: Stop search with Kannada and English support
 * GET /api/public/stops/search?q=Infosys
 */
async function searchStops(req, res) {
  try {
    const query = (req.query.q || '').trim().toLowerCase();
    const limit = Math.min(20, Math.max(1, parseInt(req.query.limit) || 10));

    if (!query) {
      return res.status(200).json([]);
    }

    const allStops = await getAllUnifiedStops();

    const matches = allStops.filter(stop => {
      const nameMatch = stop.name.toLowerCase().includes(query);
      const knMatch = stop.nameKannada && stop.nameKannada.includes(query);
      return nameMatch || knMatch;
    });

    res.status(200).json(matches.slice(0, limit));
  } catch (error) {
    res.status(500).json({ message: 'Error searching stops', error: error.message });
  }
}

/**
 * Public: "Next bus at my stop" view
 * GET /api/public/stops/:stopId/next-buses
 */
async function getNextBusesAtStop(req, res) {
  try {
    const { stopId } = req.params;

    // 1. Locate the stop
    let stopDoc = null;
    let parentRoute = null;

    if (stopId.match(/^[0-9a-fA-F]{24}$/)) {
      stopDoc = await Stop.findById(stopId).populate('route');
    }

    if (!stopDoc) {
      // Check in embedded stops of Route
      parentRoute = await Route.findOne({ 'stops._id': stopId });
      if (parentRoute) {
        const found = parentRoute.stops.id(stopId);
        if (found) {
          stopDoc = {
            _id: found._id,
            name: found.name,
            nameKannada: getKannadaName(found.name, found.nameKannada),
            location: { latitude: found.latitude, longitude: found.longitude },
            chainage: 0,
            route: parentRoute
          };
        }
      }
    }

    if (!stopDoc) {
      return res.status(404).json({ message: 'Bus stop not found' });
    }

    const targetRoute = stopDoc.route;
    if (!targetRoute) {
      return res.status(404).json({ message: 'Associated route not found for stop' });
    }

    // 2. Find active buses on this route
    const buses = await Bus.find({ assignedRoute: targetRoute._id, status: 'active' });

    // 3. For each active bus, calculate arrival ETA
    const isReal = targetRoute.dataSource === 'real-depot';
    const confirmedStops = await Stop.find({ route: targetRoute._id, confirmed: true }).sort({ chainage: 1 });

    const approachingBuses = [];

    for (const bus of buses) {
      if (!bus.currentLocation || !bus.currentLocation.latitude) continue;

      let etaMinutes = null;
      let engineName = 'Placeholder Fixed-Speed ETA';
      let engine = 'placeholder-fixed-speed';
      let hasPassed = false;
      let distanceKm = 0;
      let liveSpeed = bus.currentLocation.speed || 0;
      let honestLabelling = 'Demonstration route schedule.';

      if (isReal) {
        const profileEta = calculateProfileETA(
          targetRoute,
          bus.currentLocation,
          stopDoc,
          {
            confirmedStops,
            recentSpeedKmh: bus.currentLocation.speed
          }
        );

        etaMinutes = profileEta.etaMinutes;
        engine = profileEta.engine;
        engineName = profileEta.engineName;
        distanceKm = profileEta.distanceRemainingKm;
        honestLabelling = profileEta.honestLabelling;

        // Check chainage if available
        if (targetRoute.geometry?.vertices?.length >= 2 && stopDoc.chainage > 0) {
          const match = projectPointToLine(bus.currentLocation, targetRoute.geometry.vertices);
          if (match.alongRouteDistanceMeters > stopDoc.chainage + 50) {
            hasPassed = true;
          }
        }
      } else {
        const stopLat = stopDoc.location.latitude;
        const stopLon = stopDoc.location.longitude;
        etaMinutes = calculateETA(bus.currentLocation, { latitude: stopLat, longitude: stopLon });
        const distM = haversineDistanceMeters(bus.currentLocation, { latitude: stopLat, longitude: stopLon });
        distanceKm = Math.round((distM / 1000) * 10) / 10;
        honestLabelling = 'Simple fixed-speed demonstration ETA (25 km/h)';
      }

      // Check capacity and booked seats
      const bookedCount = await Booking.countDocuments({
        bus: bus._id,
        status: { $in: ['confirmed', 'used'] }
      });
      const capacity = bus.capacity || 45;
      const availableSeats = Math.max(0, capacity - bookedCount);

      let crowdingStatus = 'low';
      if (availableSeats <= 5) crowdingStatus = 'high';
      else if (availableSeats <= 18) crowdingStatus = 'medium';

      approachingBuses.push({
        busId: bus._id,
        busNumber: bus.busNumber,
        routeId: targetRoute._id,
        routeName: targetRoute.displayName || targetRoute.name,
        etaMinutes,
        distanceKm,
        hasPassed,
        liveSpeed,
        liveStatus: bus.liveStatus || 'simulated',
        capacity,
        availableSeats,
        crowdingStatus,
        engine,
        engineName,
        honestLabelling,
        lastUpdated: bus.currentLocation.timestamp || new Date()
      });
    }

    // Sort approaching buses: those not passed first, then by lowest ETA
    approachingBuses.sort((a, b) => {
      if (a.hasPassed !== b.hasPassed) return a.hasPassed ? 1 : -1;
      return (a.etaMinutes || 999) - (b.etaMinutes || 999);
    });

    res.status(200).json({
      stop: {
        id: stopDoc._id,
        name: stopDoc.name,
        nameKannada: getKannadaName(stopDoc.name, stopDoc.nameKannada),
        location: stopDoc.location,
        chainage: stopDoc.chainage
      },
      route: {
        id: targetRoute._id,
        name: targetRoute.name,
        displayName: targetRoute.displayName || targetRoute.name,
        dataSource: targetRoute.dataSource
      },
      activeBusesCount: buses.length,
      approachingCount: approachingBuses.filter(b => !b.hasPassed).length,
      nextBuses: approachingBuses
    });
  } catch (error) {
    res.status(500).json({ message: 'Error retrieving next buses at stop', error: error.message });
  }
}

module.exports = {
  getNearestStops,
  searchStops,
  getNextBusesAtStop
};
