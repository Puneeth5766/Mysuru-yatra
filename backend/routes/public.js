const express = require('express');
const router = express.Router();
const Route = require('../models/Route');
const Bus = require('../models/Bus');
const Stop = require('../models/Stop');
const { calculateETA, calculateProfileETA, getRouteSegments } = require('../utils/etaCalculator');
const alertController = require('../controllers/alertController');
const passengerController = require('../controllers/passengerController');
const { limitPublicLookupRate } = require('../middleware/rateLimiter');
const { validateCoordinates, validateStopSearch } = require('../middleware/validationMiddleware');

// Mysuru Kannada landmark translations fallback dictionary
const KANNADA_FALLBACK = {
  'city bus station (cbs)': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'city bus stand': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'ksrtc suburb bus stand': 'ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ ಸಬರ್ಬ್ ಬಸ್ ನಿಲ್ದಾಣ',
  'suburban bus stand': 'ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ ಸಬರ್ಬ್ ಬಸ್ ನಿಲ್ದಾಣ',
  'mysore railway station': 'ಮೈಸೂರು ರೈಲ್ವೇ ನಿಲ್ದಾಣ',
  'mysore palace': 'ಮೈಸೂರು ಅರಮನೆ',
  'metropole circle': 'ಮೆಟ್ರೋಪೋಲ್ ವೃತ್ತ',
  'ramaswamy circle': 'ರಾಮಸ್ವಾಮಿ ವೃತ್ತ',
  'vontikoppal temple': 'ವಂಟಿಕೊಪ್ಪಲ್ ದೇವಸ್ಥಾನ',
  'hinkal flyover / signal': 'ಹಿನಕಲ್ ಸಿಗ್ನಲ್',
  'infosys campus gate': 'ಇನ್ಫೋಸಿಸ್ ಗೇಟ್',
  'infosys campus': 'ಇನ್ಫೋಸಿಸ್ ಗೇಟ್',
  'm.i.t college': 'ಎಂ.ಐ.ಟಿ ಕಾಲೇಜು',
  'vani vilas market': 'ವಾಣಿ ವಿಲಾಸ ಮಾರುಕಟ್ಟೆ',
  'saraswathipuram 1st main': 'ಸರಸ್ವತಿಪುರಂ',
  'panchavati': 'ಪಂಚವಟಿ',
  'yelawala bus stand': 'ಇಲವಾಲ ಬಸ್ ನಿಲ್ದಾಣ',
  'sharadadevi nagar': 'ಶಾರದಾದೇವಿ ನಗರ',
  'nanjangud bus terminal': 'ನಂಜನಗೂಡು ಬಸ್ ನಿಲ್ದಾಣ',
  'hebbal industrial area': 'ಹೆಬ್ಬಾಳ್ ಕೈಗಾರಿಕಾ ಪ್ರದೇಶ',
  'mysore zoo gate': 'ಮೈಸೂರು ಮೃಗಾಲಯ',
  'mysore zoo': 'ಮೈಸೂರು ಮೃಗಾಲಯ',
  'srirangapatna bus stand': 'ಶ್ರೀರಂಗಪಟ್ಟಣ',
  'j.p nagar last stop': 'ಜೆ.ಪಿ ನಗರ',
  'kadakola station': 'ಕಡಕೋಳ',
  'agrahara circle': 'ಅಗ್ರಹಾರ ವೃತ್ತ',
  'bannimantap depot': 'ಬನ್ನಿಮಂಟಪ ಘಟಕ',
  'gaddige hunsur rd': 'ಗದ್ದಿಗೆ',
  'bogadi ring road': 'ಬೋಗಾದಿ ರಿಂಗ್ ರಸ್ತೆ',
  'nie college campus': 'ಎನ್‌ಐ‌ಇ ಕಾಲೇಜು',
  'karanji lake entrance': 'ಕಾರಂಜಿ ಕೆರೆ',
  'jayalakshmipuram': 'ಜಯಲಕ್ಷ್ಮಿಪುರಂ',
  'sri rampura water tank': 'ಶ್ರೀ ರಾಮ್‌ಪುರ',
  't. narasipura bus terminal': 'ಟಿ. ನರಸೀಪುರ ಬಸ್ ನಿಲ್ದಾಣ',
  'tirumakudalu circle': 'ತಿರುಮಲಕೂಡಲು ವೃತ್ತ',
  'b.e.m.l nagar': 'ಬಿ.ಇ.ಎಂ.ಎಲ್ ನಗರ',
  'chamundeshwari temple': 'ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಸ್ಥಾನ',
  'chamundi hill temple': 'ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಸ್ಥಾನ',
  'gokulam park': 'ಗೋಕುಲಂ ಪಾರ್ಕ್',
  'gokulam': 'ಗೋಕುಲಂ ಪಾರ್ಕ್',
  'pandavapura station': 'ಪಾಂಡವಪುರ',
  'baby mutt': 'ಬೇಬಿ ಮಠ',
  'l&t factory gate': 'ಎಲ್&ಟಿ ಗೇಟ್',
  'kuvempunagar bus depot': 'ಕುವೆಂಪುನಗರ',
  'kuvempunagar': 'ಕುವೆಂಪುನಗರ',
  'vijayanagar 3rd stage': 'ವಿಜಯನಗರ 3ನೇ ಹಂತ',
  'hardinje circle': 'ಹಾರ್ದಿಂಜ್ ವೃತ್ತ',
  'foothill nandi road': 'ಬೆಟ್ಟದ ಅಡಿಭಾಗ',
  'chamundi foothills': 'ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ತಪ್ಪಲು',
  'exhibition grounds': 'ದಸರಾ ವಸ್ತುಪ್ರದರ್ಶನ ಮೈದಾನ'
};

function getKannadaFallback(name, existingKn) {
  if (existingKn && String(existingKn).trim()) return String(existingKn).trim();
  const lower = String(name || '').toLowerCase().trim();
  if (KANNADA_FALLBACK[lower]) return KANNADA_FALLBACK[lower];
  for (const [key, val] of Object.entries(KANNADA_FALLBACK)) {
    if (lower.includes(key)) return val;
  }
  return null;
}

// Helper to format a public route object without exposing raw depot identifiers
async function formatPublicRoute(route) {
  let stopDocs = await Stop.find({ route: route._id, confirmed: true }).sort({ chainage: 1 });
  if (!stopDocs || stopDocs.length === 0) {
    stopDocs = await Stop.find({ route: route._id }).sort({ chainage: 1 });
  }

  let stops = [];
  if (stopDocs && stopDocs.length > 0) {
    stops = stopDocs.map(s => {
      const lat = s.location?.latitude ?? s.latitude;
      const lon = s.location?.longitude ?? s.longitude;
      return {
        id: s._id,
        _id: s._id,
        name: s.name,
        nameKannada: getKannadaFallback(s.name, s.nameKannada),
        location: { latitude: lat, longitude: lon },
        latitude: lat,
        longitude: lon,
        chainage: s.chainage || 0,
        type: s.type || 'regular'
      };
    }).filter(s => s.latitude && s.longitude);
  } else if (route.stops && route.stops.length > 0) {
    stops = route.stops.map(s => {
      const lat = s.latitude ?? s.location?.latitude;
      const lon = s.longitude ?? s.location?.longitude;
      return {
        id: s._id || s.id,
        _id: s._id || s.id,
        name: s.name,
        nameKannada: getKannadaFallback(s.name, s.nameKannada),
        location: { latitude: lat, longitude: lon },
        latitude: lat,
        longitude: lon,
        chainage: s.chainage || 0,
        type: s.type || 'regular'
      };
    }).filter(s => s.latitude && s.longitude);
  }

  // Generate geometry coordinates if missing but stops are present
  let geometry = route.geometry?.coordinates && route.geometry.coordinates.length > 0
    ? { type: 'LineString', coordinates: route.geometry.coordinates }
    : null;

  if (!geometry && stops.length > 1) {
    geometry = {
      type: 'LineString',
      coordinates: stops.map(s => [s.longitude, s.latitude])
    };
  }

  return {
    _id: route._id,
    name: route.name,
    displayName: route.displayName || (route.dataSource === 'real-depot' ? 'Route 1851 (name pending)' : route.name),
    dataSource: route.dataSource || 'demo',
    provenanceNote: route.provenanceNote || (route.dataSource === 'real-depot' ? 'Recorded GPS trip, 1 Sep 2026' : 'Simulated demonstration route'),
    directionLabel: route.directionLabel || (route.dataSource === 'real-depot' ? 'outbound, recorded' : 'outbound'),
    stopsPending: route.stopsPending !== undefined ? route.stopsPending : (stops.length < 2),
    totalLengthMeters: route.totalLengthMeters || 0,
    startPoint: route.startPoint,
    endPoint: route.endPoint,
    geometry,
    stops
  };
}

// Public route to get all routes
router.get('/routes', async (req, res) => {
  try {
    const routes = await Route.find();
    const formatted = await Promise.all(routes.map(formatPublicRoute));
    res.status(200).json(formatted);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Public route to get single route detail
router.get('/routes/:id', async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) return res.status(404).json({ message: 'Route not found' });
    const formatted = await formatPublicRoute(route);
    res.status(200).json(formatted);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Public route to get all active buses
router.get('/buses', async (req, res) => {
  try {
    const buses = await Bus.find({ status: 'active' }).populate('assignedRoute');
    res.status(200).json(buses);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Public route to get ETAs for a specific route (WP4 Calibrated Adaptive ETA Engine)
router.get('/routes/:id/etas', async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) return res.status(404).json({ message: 'Route not found' });

    // Find nearest active bus or replay bus on this route
    const buses = await Bus.find({ assignedRoute: route._id, status: 'active' });
    const targetBus = buses.find(b => b.currentLocation);

    // Fetch confirmed stops first, fallback to all route stops, fallback to route.stops
    let confirmedStops = await Stop.find({ route: route._id, confirmed: true }).sort({ chainage: 1 });
    if (!confirmedStops || confirmedStops.length === 0) {
      confirmedStops = await Stop.find({ route: route._id }).sort({ chainage: 1 });
    }
    const stopsToEstimate = (confirmedStops && confirmedStops.length > 0) ? confirmedStops : (route.stops || []);

    const isReal = route.dataSource === 'real-depot';

    const etas = stopsToEstimate.map(stop => {
      if (!targetBus || !targetBus.currentLocation) {
        return {
          stopId: stop._id,
          etaMinutes: null,
          engine: isReal ? 'calibrated-adaptive' : 'placeholder-fixed-speed',
          engineName: isReal ? 'Calibrated, adaptive ETA' : 'Placeholder Fixed-Speed ETA',
          basis: 'no active vehicle on route',
          sampleCount: 0,
          lowConfidence: true,
          honestLabelling: isReal
            ? 'Calibrated, adaptive ETA. Awaiting active vehicle telemetry on corridor.'
            : 'Demonstration route schedule.'
        };
      }

      if (isReal) {
        const profileEta = calculateProfileETA(
          route,
          targetBus.currentLocation,
          stop,
          {
            confirmedStops,
            recentSpeedKmh: targetBus.currentLocation.speed
          }
        );

        return {
          stopId: stop._id,
          etaMinutes: profileEta.etaMinutes,
          engine: profileEta.engine,
          engineName: profileEta.engineName,
          basis: profileEta.basis,
          sampleCount: profileEta.sampleCount,
          lowConfidence: profileEta.lowConfidence,
          distanceRemainingKm: profileEta.distanceRemainingKm,
          movingTimeMinutes: profileEta.movingTimeMinutes,
          haltTimeMinutes: profileEta.haltTimeMinutes,
          stopHaltCount: profileEta.stopHaltCount,
          stopHaltDurationSec: profileEta.stopHaltDurationSec,
          aheadHaltsCount: profileEta.aheadHaltsCount,
          aheadHaltsDurationSec: profileEta.aheadHaltsDurationSec,
          liveSpeedAdjustment: profileEta.liveSpeedAdjustment,
          honestLabelling: profileEta.honestLabelling
        };
      } else {
        const stopLat = stop.location ? stop.location.latitude : stop.latitude;
        const stopLon = stop.location ? stop.location.longitude : stop.longitude;
        const eta = calculateETA(targetBus.currentLocation, { latitude: stopLat, longitude: stopLon });
        return {
          stopId: stop._id,
          etaMinutes: eta,
          engine: 'placeholder-fixed-speed',
          engineName: 'Placeholder Fixed-Speed ETA',
          basis: 'placeholder-speed',
          sampleCount: 0,
          lowConfidence: true,
          honestLabelling: 'Simple fixed-speed demonstration ETA (25 km/h)'
        };
      }
    });

    res.status(200).json({
      routeId: route._id,
      engine: isReal ? 'calibrated-adaptive' : 'placeholder-fixed-speed',
      engineName: isReal ? 'Calibrated, adaptive ETA' : 'Placeholder Fixed-Speed ETA',
      engineDescription: isReal
        ? 'Delays come from halts, not slow driving. Uses empirical segment speed profile (typically 28–31 km/h moving), typical halt times at stops (30s dwell), and adjusts live using recent measured vehicle speed. Calibrated empirical model, not a trained ML model.'
        : 'Placeholder fixed speed (25 km/h) for demonstration route.',
      activeBus: targetBus ? {
        busNumber: targetBus.busNumber,
        currentSpeed: targetBus.currentLocation?.speed || 0,
        liveStatus: targetBus.liveStatus,
        source: targetBus.currentLocation?.source || targetBus.source
      } : null,
      etas
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Public route to inspect route segments & empirical speed profile (WP4)
router.get('/routes/:id/segments', async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) return res.status(404).json({ message: 'Route not found' });

    let confirmedStops = await Stop.find({ route: route._id, confirmed: true }).sort({ chainage: 1 });
    if (!confirmedStops || confirmedStops.length === 0) {
      confirmedStops = await Stop.find({ route: route._id }).sort({ chainage: 1 });
    }
    const segments = getRouteSegments(route, confirmedStops);

    const totalMovingSec = segments.reduce((sum, s) => sum + (s.typicalMovingSeconds || 0), 0);
    const totalHaltSec = segments.reduce((sum, s) => sum + (s.typicalHaltSeconds || 0) + (s.inRouteHaltsDurationSec || 0), 0);
    const totalDistKm = segments.reduce((sum, s) => sum + (s.distanceKm || 0), 0);

    const avgMovingSpeed = totalMovingSec > 0
      ? Math.round(((totalDistKm / (totalMovingSec / 3600))) * 10) / 10
      : 28.8;

    res.status(200).json({
      routeId: route._id,
      routeName: route.displayName || route.name,
      dataSource: route.dataSource,
      totalLengthMeters: route.totalLengthMeters,
      totalLengthKm: Math.round((route.totalLengthMeters / 1000) * 100) / 100,
      engine: route.dataSource === 'real-depot' ? 'calibrated-adaptive' : 'placeholder-fixed-speed',
      summary: {
        totalSegments: segments.length,
        avgMovingSpeedKmh: avgMovingSpeed, // typically 28–31 km/h moving
        totalMovingMinutes: Math.round((totalMovingSec / 60) * 10) / 10,
        totalHaltMinutes: Math.round((totalHaltSec / 60) * 10) / 10,
        totalDurationMinutes: Math.round(((totalMovingSec + totalHaltSec) / 60) * 10) / 10
      },
      segments,
      honestLabelling: 'Calibrated, adaptive route segmentation. Derived from empirical depot trip (28–31 km/h moving + 30s stop dwells). Not a trained ML model.'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// WP7: Public Service Alerts
router.get('/alerts', alertController.getPublicAlerts);

// WP7: Passenger Nearest Stops
router.get('/stops/nearest', limitPublicLookupRate, validateCoordinates, passengerController.getNearestStops);

// WP7: Passenger Bilingual Stop Search
router.get('/stops/search', limitPublicLookupRate, validateStopSearch, passengerController.searchStops);

// WP7: Next Bus At My Stop View
router.get('/stops/:stopId/next-buses', limitPublicLookupRate, passengerController.getNextBusesAtStop);

module.exports = router;
