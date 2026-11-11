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
  'city bus stand': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'city bus station': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'city bus stand (cbs)': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'city bus station (cbs)': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'cbs': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'mysore railway station': 'ಮೈಸೂರು ರೈಲ್ವೇ ನಿಲ್ದಾಣ',
  'exhibition grounds': 'ದಸರಾ ವಸ್ತುಪ್ರದರ್ಶನ ಮೈದಾನ',
  'mysore zoo': 'ಶ್ರೀ ಚಾಮರಾಜೇಂದ್ರ ಮೃಗಾಲಯ',
  'mysore zoo gate': 'ಮೈಸೂರು ಮೃಗಾಲಯ',
  'chamundi foothills': 'ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ತಪ್ಪಲು',
  'chamundi hill temple': 'ಶ್ರೀ ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಾಲಯ',
  'chamundeshwari temple': 'ಶ್ರೀ ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಾಲಯ',
  'yadavagiri industrial area': 'ಯಾದವಗಿರಿ ಕೈಗಾರಿಕಾ ಪ್ರದೇಶ',
  'hebbal industrial area': 'ಹೆಬ್ಬಾಳ್ ಕೈಗಾರಿಕಾ ಪ್ರದೇಶ',
  'hebbal industrial estate': 'ಹೆಬ್ಬಾಳ ಇಂಡಸ್ಟ್ರಿಯಲ್ ಎಸ್ಟೇಟ್',
  'infosys campus': 'ಇನ್ಫೋಸಿಸ್ ಗೇಟ್',
  'infosys campus gate': 'ಇನ್ಫೋಸಿಸ್ ಗೇಟ್',
  'infosys campus gate 1': 'ಇನ್ಫೋಸಿಸ್ ಕ್ಯಾಂಪಸ್ ಗೇಟ್ 1',
  'suburban bus stand': 'ಸುಬರ್ಬನ್ ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ ಬಸ್ ನಿಲ್ದಾಣ',
  'ksrtc suburb bus stand': 'ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ ಸಬರ್ಬ್ ಬಸ್ ನಿಲ್ದಾಣ',
  'kuvempunagar': 'ಕುವೆಂಪುನಗರ',
  'kuvempunagar bus depot': 'ಕುವೆಂಪುನಗರ',
  'gokulam': 'ಗೋಕುಲಂ',
  'gokulam park': 'ಗೋಕುಲಂ ಪಾರ್ಕ್',
  'ramaswamy circle': 'ರಾಮಸ್ವಾಮಿ ವೃತ್ತ',
  'kr circle': 'ಕೆ.ಆರ್. ವೃತ್ತ',
  'hardinge circle': 'ಜಯಚಾಮರಾಜೇಂದ್ರ ವೃತ್ತ (ಹಾರ್ಡಿಂಜ್ ವೃತ್ತ)',
  'hardinje circle': 'ಹಾರ್ದಿಂಜ್ ವೃತ್ತ',
  'ballal circle': 'ಬಲ್ಲಾಳ್ ವೃತ್ತ',
  'metropole circle': 'ಮೆಟ್ರೋಪೋಲ್ ವೃತ್ತ',
  'vontikoppal temple': 'ವಂಟಿಕೊಪ್ಪಲ್ ದೇವಸ್ಥಾನ',
  'hinkal flyover / signal': 'ಹಿನಕಲ್ ಸಿಗ್ನಲ್',
  'm.i.t college': 'ಎಂ.ಐ.ಟಿ ಕಾಲೇಜು',
  'vani vilas market': 'ವಾಣಿ ವಿಲಾಸ ಮಾರುಕಟ್ಟೆ',
  'saraswathipuram 1st main': 'ಸರಸ್ವತಿಪುರಂ',
  'panchavati': 'ಪಂಚವಟಿ',
  'yelawala bus stand': 'ಇಲವಾಲ ಬಸ್ ನಿಲ್ದಾಣ',
  'sharadadevi nagar': 'ಶಾರದಾದೇವಿ ನಗರ',
  'nanjangud bus terminal': 'ನಂಜನಗೂಡು ಬಸ್ ನಿಲ್ದಾಣ',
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
  'pandavapura station': 'ಪಾಂಡವಪುರ',
  'baby mutt': 'ಬೇಬಿ ಮಠ',
  'l&t factory gate': 'ಎಲ್&ಟಿ ಗೇಟ್',
  'vijayanagar 3rd stage': 'ವಿಜಯನಗರ 3ನೇ ಹಂತ',
  'foothill nandi road': 'ಬೆಟ್ಟದ ಅಡಿಭಾಗ'
};

function getKannadaName(englishName, existingKn) {
  if (existingKn && String(existingKn).trim()) return String(existingKn).trim();
  const lower = (englishName || '').toLowerCase().trim();
  if (MYSORE_KANNADA_DICT[lower]) return MYSORE_KANNADA_DICT[lower];
  for (const [key, val] of Object.entries(MYSORE_KANNADA_DICT)) {
    if (lower.includes(key)) return val;
  }
  return null;
}

// Master verified bus stops across Mysuru network (from OSM / KSRTC datasets)
const VERIFIED_MYSURU_STOPS_FALLBACK = [
  { id: 'STP_CITY_BUS_STATION_CBS', name: 'City Bus Station (CBS)', nameKannada: 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)', lat: 12.3052, lon: 76.6551, type: 'terminus' },
  { id: 'STP_KSRTC_SUBURB_BUS_STAND', name: 'KSRTC Suburb Bus Stand', nameKannada: 'ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ ಸಬರ್ಬ್ ಬಸ್ ನಿಲ್ದಾಣ', lat: 12.3103, lon: 76.6538, type: 'terminus' },
  { id: 'STP_MYSORE_RAILWAY_STATION', name: 'Mysore Railway Station', nameKannada: 'ಮೈಸೂರು ರೈಲ್ವೇ ನಿಲ್ದಾಣ', lat: 12.3162, lon: 76.6441, type: 'regular' },
  { id: 'STP_MYSORE_PALACE', name: 'Mysore Palace', nameKannada: 'ಮೈಸೂರು ಅರಮನೆ', lat: 12.3051, lon: 76.6552, type: 'regular' },
  { id: 'STP_METROPOLE_CIRCLE', name: 'Metropole Circle', nameKannada: 'ಮೆಟ್ರೋಪೋಲ್ ವೃತ್ತ', lat: 12.3115, lon: 76.6462, type: 'regular' },
  { id: 'STP_RAMASWAMY_CIRCLE', name: 'Ramaswamy Circle', nameKannada: 'ರಾಮಸ್ವಾಮಿ ವೃತ್ತ', lat: 12.3015, lon: 76.6450, type: 'regular' },
  { id: 'STP_VONTIKOPPAL_TEMPLE', name: 'Vontikoppal Temple', nameKannada: 'ವಂಟಿಕೊಪ್ಪಲ್ ದೇವಸ್ಥಾನ', lat: 12.3278, lon: 76.6375, type: 'regular' },
  { id: 'STP_HINKAL_FLYOVER___SIGNAL', name: 'Hinkal Flyover / Signal', nameKannada: 'ಹಿನಕಲ್ ಸಿಗ್ನಲ್', lat: 12.3412, lon: 76.6105, type: 'regular' },
  { id: 'STP_INFOSYS_CAMPUS_GATE', name: 'Infosys Campus Gate', nameKannada: 'ಇನ್ಫೋಸಿಸ್ ಗೇಟ್', lat: 12.3510, lon: 76.5862, type: 'terminus' },
  { id: 'STP_MIT_COLLEGE', name: 'M.I.T College', nameKannada: 'ಎಂ.ಐ.ಟಿ ಕಾಲೇಜು', lat: 12.3680, lon: 76.6020, type: 'regular' },
  { id: 'STP_VANI_VILAS_MARKET', name: 'Vani Vilas Market', nameKannada: 'ವಾಣಿ ವಿಲಾಸ ಮಾರುಕಟ್ಟೆ', lat: 12.2980, lon: 76.6490, type: 'regular' },
  { id: 'STP_SARASWATHIPURAM_1ST_MAIN', name: 'Saraswathipuram 1st Main', nameKannada: 'ಸರಸ್ವತಿಪುರಂ', lat: 12.3020, lon: 76.6320, type: 'regular' },
  { id: 'STP_PANCHAVATI', name: 'Panchavati', nameKannada: 'ಪಂಚವಟಿ', lat: 12.3361, lon: 76.6318, type: 'regular' },
  { id: 'STP_YELAWALA_BUS_STAND', name: 'Yelawala Bus Stand', nameKannada: 'ಇಲವಾಲ ಬಸ್ ನಿಲ್ದಾಣ', lat: 12.3582, lon: 76.5410, type: 'terminus' },
  { id: 'STP_SHARADADEVI_NAGAR', name: 'Sharadadevi Nagar', nameKannada: 'ಶಾರದಾದೇವಿ ನಗರ', lat: 12.2980, lon: 76.6120, type: 'regular' },
  { id: 'STP_NANJANGUD_BUS_TERMINAL', name: 'Nanjangud Bus Terminal', nameKannada: 'ನಂಜನಗೂಡು ಬಸ್ ನಿಲ್ದಾಣ', lat: 12.1180, lon: 76.6812, type: 'terminus' },
  { id: 'STP_HEBBAL_INDUSTRIAL_AREA', name: 'Hebbal Industrial Area', nameKannada: 'ಹೆಬ್ಬಾಳ್ ಕೈಗಾರಿಕಾ ಪ್ರದೇಶ', lat: 12.3615, lon: 76.6120, type: 'regular' },
  { id: 'STP_MYSORE_ZOO_GATE', name: 'Mysore Zoo Gate', nameKannada: 'ಮೈಸೂರು ಮೃಗಾಲಯ', lat: 12.3018, lon: 76.6645, type: 'regular' },
  { id: 'STP_SRIRANGAPATNA_BUS_STAND', name: 'Srirangapatna Bus Stand', nameKannada: 'ಶ್ರೀರಂಗಪಟ್ಟಣ', lat: 12.4210, lon: 76.6950, type: 'terminus' },
  { id: 'STP_JP_NAGAR_LAST_STOP', name: 'J.P Nagar Last Stop', nameKannada: 'ಜೆ.ಪಿ ನಗರ', lat: 12.2590, lon: 76.6510, type: 'terminus' },
  { id: 'STP_KADAKOLA_STATION', name: 'Kadakola Station', nameKannada: 'ಕಡಕೋಳ', lat: 12.1810, lon: 76.6620, type: 'regular' },
  { id: 'STP_AGRAHARA_CIRCLE', name: 'Agrahara Circle', nameKannada: 'ಅಗ್ರಹಾರ ವೃತ್ತ', lat: 12.2935, lon: 76.6480, type: 'regular' },
  { id: 'STP_BANNIMANTAP_DEPOT', name: 'Bannimantap Depot', nameKannada: 'ಬನ್ನಿಮಂಟಪ ಘಟಕ', lat: 12.3350, lon: 76.6515, type: 'regular' },
  { id: 'STP_GADDIGE_HUNSUR_RD', name: 'Gaddige Hunsur Rd', nameKannada: 'ಗದ್ದಿಗೆ', lat: 12.2510, lon: 76.4520, type: 'regular' },
  { id: 'STP_BOGADI_RING_ROAD', name: 'Bogadi Ring Road', nameKannada: 'ಬೋಗಾದಿ ರಿಂಗ್ ರಸ್ತೆ', lat: 12.2950, lon: 76.5980, type: 'regular' },
  { id: 'STP_NIE_COLLEGE_CAMPUS', name: 'NIE College Campus', nameKannada: 'ಎನ್‌ಐ‌ಇ ಕಾಲೇಜು', lat: 12.2810, lon: 76.6410, type: 'regular' },
  { id: 'STP_KARANJI_LAKE_ENTRANCE', name: 'Karanji Lake Entrance', nameKannada: 'ಕಾರಂಜಿ ಕೆರೆ', lat: 12.3005, lon: 76.6710, type: 'regular' },
  { id: 'STP_JAYALAKSHMIPURAM', name: 'Jayalakshmipuram', nameKannada: 'ಜಯಲಕ್ಷ್ಮಿಪುರಂ', lat: 12.3150, lon: 76.6280, type: 'regular' },
  { id: 'STP_SRI_RAMPURA_WATER_TANK', name: 'Sri Rampura Water Tank', nameKannada: 'ಶ್ರೀ ರಾಮ್‌ಪುರ', lat: 12.2680, lon: 76.6310, type: 'regular' },
  { id: 'STP_T_NARASIPURA_BUS_TERMINAL', name: 'T. Narasipura Bus Terminal', nameKannada: 'ಟಿ. ನರಸೀಪುರ ಬಸ್ ನಿಲ್ದಾಣ', lat: 12.2105, lon: 76.9021, type: 'terminus' },
  { id: 'STP_TIRUMAKUDALU_CIRCLE', name: 'Tirumakudalu Circle', nameKannada: 'ತಿರುಮಲಕೂಡಲು ವೃತ್ತ', lat: 12.2120, lon: 76.8980, type: 'regular' },
  { id: 'STP_BEML_NAGAR', name: 'B.E.M.L Nagar', nameKannada: 'ಬಿ.ಇ.ಎಂ.ಎಲ್ ನಗರ', lat: 12.2610, lon: 76.6190, type: 'regular' },
  { id: 'STP_CHAMUNDESHWARI_TEMPLE', name: 'Chamundeshwari Temple', nameKannada: 'ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಸ್ಥಾನ', lat: 12.2748, lon: 76.6706, type: 'terminus' },
  { id: 'STP_GOKULAM_PARK', name: 'Gokulam Park', nameKannada: 'ಗೋಕುಲಂ ಪಾರ್ಕ್', lat: 12.3310, lon: 76.6250, type: 'regular' },
  { id: 'STP_PANDAVAPURA_STATION', name: 'Pandavapura Station', nameKannada: 'ಪಾಂಡವಪುರ', lat: 12.4850, lon: 76.6720, type: 'terminus' },
  { id: 'STP_BABY_MUTT', name: 'Baby Mutt', nameKannada: 'ಬೇಬಿ ಮಠ', lat: 12.4920, lon: 76.6810, type: 'regular' },
  { id: 'STP_LT_FACTORY_GATE', name: 'L&T Factory Gate', nameKannada: 'ಎಲ್&ಟಿ ಗೇಟ್', lat: 12.3521, lon: 76.6210, type: 'regular' },
  { id: 'STP_KUVEMPUNAGAR_BUS_DEPOT', name: 'Kuvempunagar Bus Depot', nameKannada: 'ಕುವೆಂಪುನಗರ', lat: 12.2850, lon: 76.6290, type: 'terminus' },
  { id: 'STP_VIJAYANAGAR_3RD_STAGE', name: 'Vijayanagar 3rd Stage', nameKannada: 'ವಿಜಯನಗರ 3ನೇ ಹಂತ', lat: 12.3380, lon: 76.6010, type: 'regular' },
  { id: 'STP_HARDINJE_CIRCLE', name: 'Hardinje Circle', nameKannada: 'ಹಾರ್ದಿಂಜ್ ವೃತ್ತ', lat: 12.3041, lon: 76.6580, type: 'regular' },
  { id: 'STP_FOOTHILL_NANDI_ROAD', name: 'Foothill Nandi Road', nameKannada: 'ಬೆಟ್ಟದ ಅಡಿಭಾಗ', lat: 12.2920, lon: 76.6780, type: 'regular' },
  { id: 'STP_EXHIBITION_GROUNDS', name: 'Exhibition Grounds', nameKannada: 'ದಸರಾ ವಸ್ತುಪ್ರದರ್ಶನ ಮೈದಾನ', lat: 12.3015, lon: 76.6610, type: 'regular' },
  { id: 'STP_CHAMUNDI_FOOTHILLS', name: 'Chamundi Foothills', nameKannada: 'ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ತಪ್ಪಲು', lat: 12.2880, lon: 76.6710, type: 'regular' }
];

/**
 * Helper: Collect all available stops across both Stop collection, Route.stops, and Verified Catalog
 */
async function getAllUnifiedStops() {
  const routes = await Route.find().lean();
  const allStops = await Stop.find().populate('route', 'name displayName dataSource').lean();
  
  const stopMap = new Map();

  // 1. Add stops from Stop collection
  for (const cs of allStops) {
    const lat = cs.location?.latitude ?? cs.latitude;
    const lon = cs.location?.longitude ?? cs.longitude;
    if (!lat || !lon) continue;

    const key = `${cs.name.toLowerCase().trim()}_${lat.toFixed(4)}_${lon.toFixed(4)}`;
    const kn = getKannadaName(cs.name, cs.nameKannada);
    const rInfo = cs.route ? {
      id: cs.route._id,
      name: cs.route.displayName || cs.route.name,
      dataSource: cs.route.dataSource
    } : null;

    if (!stopMap.has(key)) {
      stopMap.set(key, {
        id: cs._id.toString(),
        _id: cs._id.toString(),
        name: cs.name,
        nameKannada: kn,
        location: { latitude: lat, longitude: lon },
        latitude: lat,
        longitude: lon,
        chainage: cs.chainage || 0,
        type: cs.type || 'regular',
        routes: rInfo ? [rInfo] : [],
        isConfirmedDoc: !!cs.confirmed
      });
    } else {
      const existing = stopMap.get(key);
      if (rInfo && !existing.routes.some(r => r.id.toString() === rInfo.id.toString())) {
        existing.routes.push(rInfo);
      }
    }
  }

  // 2. Add embedded stops from routes
  for (const r of routes) {
    if (r.stops && r.stops.length > 0) {
      for (const s of r.stops) {
        const lat = s.latitude ?? s.location?.latitude;
        const lon = s.longitude ?? s.location?.longitude;
        if (!lat || !lon) continue;

        const key = `${s.name.toLowerCase().trim()}_${lat.toFixed(4)}_${lon.toFixed(4)}`;
        const kn = getKannadaName(s.name, s.nameKannada);
        const rInfo = {
          id: r._id,
          name: r.displayName || r.name,
          dataSource: r.dataSource
        };

        if (!stopMap.has(key)) {
          stopMap.set(key, {
            id: (s._id || s.id || `${r._id}_${s.name}`).toString(),
            _id: (s._id || s.id || `${r._id}_${s.name}`).toString(),
            name: s.name,
            nameKannada: kn,
            location: { latitude: lat, longitude: lon },
            latitude: lat,
            longitude: lon,
            chainage: s.chainage || 0,
            type: s.type || 'regular',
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

  // 3. Ensure master verified Mysuru bus stops are present so no bus stand is ever missing
  for (const vs of VERIFIED_MYSURU_STOPS_FALLBACK) {
    const key = `${vs.name.toLowerCase().trim()}_${vs.lat.toFixed(4)}_${vs.lon.toFixed(4)}`;
    if (!stopMap.has(key)) {
      stopMap.set(key, {
        id: vs.id,
        _id: vs.id,
        name: vs.name,
        nameKannada: vs.nameKannada,
        location: { latitude: vs.lat, longitude: vs.lon },
        latitude: vs.lat,
        longitude: vs.lon,
        chainage: 0,
        type: vs.type,
        routes: [],
        isConfirmedDoc: true
      });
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
    const limit = Math.min(25, Math.max(1, parseInt(req.query.limit) || 12));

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

    if (stopId && stopId.match(/^[0-9a-fA-F]{24}$/)) {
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
            location: {
              latitude: found.latitude ?? found.location?.latitude,
              longitude: found.longitude ?? found.location?.longitude
            },
            chainage: 0,
            route: parentRoute
          };
        }
      }
    }

    // Fallback: match by custom stop id or stop name from unified catalog
    if (!stopDoc) {
      const allUnified = await getAllUnifiedStops();
      const match = allUnified.find(s => s.id === stopId || s.name.toLowerCase() === (stopId || '').toLowerCase());
      if (match) {
        let matchedRoute = null;
        if (match.routes && match.routes.length > 0) {
          matchedRoute = await Route.findById(match.routes[0].id);
        }
        if (!matchedRoute) {
          matchedRoute = await Route.findOne();
        }
        stopDoc = {
          _id: match.id,
          name: match.name,
          nameKannada: match.nameKannada,
          location: match.location,
          chainage: match.chainage || 0,
          route: matchedRoute
        };
      }
    }

    if (!stopDoc) {
      return res.status(404).json({ message: 'Bus stop not found' });
    }

    let targetRoute = stopDoc.route;
    if (!targetRoute) {
      targetRoute = await Route.findOne();
    }

    // 2. Find active buses on this route or across fleet
    let buses = targetRoute ? await Bus.find({ assignedRoute: targetRoute._id, status: 'active' }) : [];
    if (buses.length === 0) {
      buses = await Bus.find({ status: 'active' }).limit(3);
    }

    // 3. For each active bus, calculate arrival ETA
    const isReal = targetRoute?.dataSource === 'real-depot';
    const confirmedStops = targetRoute
      ? await Stop.find({ route: targetRoute._id, confirmed: true }).sort({ chainage: 1 })
      : [];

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

      if (isReal && targetRoute) {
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
        routeId: targetRoute?._id || bus.assignedRoute,
        routeName: targetRoute?.displayName || targetRoute?.name || 'Mysuru Transit Fleet',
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
        chainage: stopDoc.chainage || 0
      },
      route: targetRoute ? {
        id: targetRoute._id,
        name: targetRoute.name,
        displayName: targetRoute.displayName || targetRoute.name,
        dataSource: targetRoute.dataSource
      } : null,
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
  getNextBusesAtStop,
  getAllUnifiedStops
};
