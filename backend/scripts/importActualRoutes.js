const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Route = require('../models/Route');
const Stop = require('../models/Stop');
const Bus = require('../models/Bus');
const Driver = require('../models/Driver');
const { haversineDistanceMeters } = require('../utils/geoCalculations');

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/smart-bus-tracking';

// Mysuru Kannada dictionary fallback
const KANNADA_FALLBACK = {
  'mysore palace': 'ಮೈಸೂರು ಅರಮನೆ',
  'city bus stand': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'city bus station': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'city bus station (cbs)': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'cbs': 'ನಗರ ಬಸ್ ನಿಲ್ದಾಣ (CBS)',
  'mysore railway station': 'ಮೈಸೂರು ರೈಲ್ವೆ ನಿಲ್ದಾಣ',
  'exhibition grounds': 'ದಸರಾ ವಸ್ತುಪ್ರದರ್ಶನ ಮೈದಾನ',
  'mysore zoo': 'ಶ್ರೀ ಚಾಮರಾಜೇಂದ್ರ ಮೃಗಾಲಯ',
  'mysore zoo gate': 'ಮೈಸೂರು ಮೃಗಾಲಯ',
  'chamundi foothills': 'ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ತಪ್ಪಲು',
  'chamundi hill temple': 'ಶ್ರೀ ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಾಲಯ',
  'chamundeshwari temple': 'ಶ್ರೀ ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಾಲಯ',
  'yadavagiri': 'ಯಾದವಗಿರಿ',
  'hebbal': 'ಹೆಬ್ಬಾಳ',
  'hebbal industrial area': 'ಹೆಬ್ಬಾಳ್ ಕೈಗಾರಿಕಾ ಪ್ರದೇಶ',
  'infosys': 'ಇನ್ಫೋಸಿಸ್ ಗೇಟ್',
  'infosys campus gate': 'ಇನ್ಫೋಸಿಸ್ ಗೇಟ್',
  'suburban bus stand': 'ಸುಬರ್ಬನ್ ಬಸ್ ನಿಲ್ದಾಣ',
  'ksrtc suburb bus stand': 'ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ ಸಬರ್ಬ್ ಬಸ್ ನಿಲ್ದಾಣ',
  'kuvempunagar': 'ಕುವೆಂಪುನಗರ',
  'kuvempunagar bus depot': 'ಕುವೆಂಪುನಗರ',
  'gokulam': 'ಗೋಕುಲಂ',
  'gokulam park': 'ಗೋಕುಲಂ ಪಾರ್ಕ್',
  'ramaswamy circle': 'ರಾಮಸ್ವಾಮಿ ವೃತ್ತ',
  'kr circle': 'ಕೆ.ಆರ್. ವೃತ್ತ',
  'hardinge circle': 'ಜಯಚಾಮರಾಜೇಂದ್ರ ವೃತ್ತ',
  'hardinje circle': 'ಹಾರ್ದಿಂಜ್ ವೃತ್ತ',
  'ballal circle': 'ಬಲ್ಲಾಳ್ ವೃತ್ತ',
  'nanjangud': 'ನಂಜನಗೂಡು',
  'nanjangud bus terminal': 'ನಂಜನಗೂಡು ಬಸ್ ನಿಲ್ದಾಣ',
  'columbia asia': 'ಕೊಲಂಬಿಯಾ ಏಷ್ಯಾ ಆಸ್ಪತ್ರೆ',
  'vijayanagar': 'ವಿಜಯನಗರ',
  'vijayanagar 3rd stage': 'ವಿಜಯನಗರ 3ನೇ ಹಂತ',
  'saraswathipuram': 'ಸರಸ್ವತಿಪುರಂ',
  'saraswathipuram 1st main': 'ಸರಸ್ವತಿಪುರಂ',
  'jayalakshmipuram': 'ಜಯಲಕ್ಷ್ಮೀಪುರಂ',
  'metagalli': 'ಮೇಟಗಳ್ಳಿ',
  'hinkal': 'ಹಿಂಕಲ್',
  'hinkal flyover / signal': 'ಹಿನಕಲ್ ಸಿಗ್ನಲ್',
  'bogadi': 'ಬೋಗಾದಿ',
  'bogadi ring road': 'ಬೋಗಾದಿ ರಿಂಗ್ ರಸ್ತೆ',
  'srirangapatna': 'ಶ್ರೀರಂಗಪಟ್ಟಣ',
  'srirangapatna bus stand': 'ಶ್ರೀರಂಗಪಟ್ಟಣ',
  'jss hospital': 'ಜೆ.ಎಸ್.ಎಸ್. ಆಸ್ಪತ್ರೆ',
  'aloka': 'ಆಲೋಕ ಗಾರ್ಡನ್ಸ್',
  'metropole circle': 'ಮೆಟ್ರೋಪೋಲ್ ವೃತ್ತ',
  'vontikoppal temple': 'ವಂಟಿಕೊಪ್ಪಲ್ ದೇವಸ್ಥಾನ',
  'm.i.t college': 'ಎಂ.ಐ.ಟಿ ಕಾಲೇಜು',
  'vani vilas market': 'ವಾಣಿ ವಿಲಾಸ ಮಾರುಕಟ್ಟೆ',
  'panchavati': 'ಪಂಚವಟಿ',
  'yelawala bus stand': 'ಇಲವಾಲ ಬಸ್ ನಿಲ್ದಾಣ',
  'sharadadevi nagar': 'ಶಾರದಾದೇವಿ ನಗರ',
  'j.p nagar last stop': 'ಜೆ.ಪಿ ನಗರ',
  'kadakola station': 'ಕಡಕೋಳ',
  'agrahara circle': 'ಅಗ್ರಹಾರ ವೃತ್ತ',
  'bannimantap depot': 'ಬನ್ನಿಮಂಟಪ ಘಟಕ',
  'gaddige hunsur rd': 'ಗದ್ದಿಗೆ',
  'nie college campus': 'ಎನ್‌ಐ‌ಇ ಕಾಲೇಜು',
  'karanji lake entrance': 'ಕಾರಂಜಿ ಕೆರೆ',
  'sri rampura water tank': 'ಶ್ರೀ ರಾಮ್‌ಪುರ',
  't. narasipura bus terminal': 'ಟಿ. ನರಸೀಪುರ ಬಸ್ ನಿಲ್ದಾಣ',
  'tirumakudalu circle': 'ತಿರುಮಲಕೂಡಲು ವೃತ್ತ',
  'b.e.m.l nagar': 'ಬಿ.ಇ.ಎಂ.ಎಲ್ ನಗರ',
  'pandavapura station': 'ಪಾಂಡವಪುರ',
  'baby mutt': 'ಬೇಬಿ ಮಠ',
  'l&t factory gate': 'ಎಲ್&ಟಿ ಗೇಟ್',
  'foothill nandi road': 'ಬೆಟ್ಟದ ಅಡಿಭಾಗ'
};

function lookupKannada(name, explicitKannada) {
  if (explicitKannada && String(explicitKannada).trim()) {
    return String(explicitKannada).trim();
  }
  const clean = String(name || '').toLowerCase().trim();
  if (KANNADA_FALLBACK[clean]) return KANNADA_FALLBACK[clean];
  for (const [key, val] of Object.entries(KANNADA_FALLBACK)) {
    if (clean.includes(key)) return val;
  }
  return null;
}

/**
 * Resolves path to bus_stops_425.xlsx dataset
 */
function findDatasetPath() {
  const possiblePaths = [
    path.join(__dirname, '../../data/bus_stops_425.xlsx'),
    path.join(__dirname, '../data/bus_stops_425.xlsx'),
    path.join(process.cwd(), 'data/bus_stops_425.xlsx'),
    path.join(process.cwd(), 'bus_stops_425.xlsx'),
    path.join(__dirname, '../../data/bus_stops_425.xls'),
    path.join(__dirname, '../data/bus_stops_425.xls'),
    path.join(process.cwd(), 'data/bus_stops_425.xls')
  ];

  for (const p of possiblePaths) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * Fuzzy column key finder
 */
function findColumn(row, regexPatterns) {
  const keys = Object.keys(row);
  for (const pat of regexPatterns) {
    const foundKey = keys.find(k => pat.test(k.trim().toLowerCase().replace(/[\s_\-\.]/g, '')));
    if (foundKey !== undefined && row[foundKey] !== undefined && row[foundKey] !== '') {
      return row[foundKey];
    }
  }
  return null;
}

/**
 * Main importer routine
 */
async function importActualRoutes() {
  console.log('====================================================');
  console.log('MYSORE YATRA - ACTUAL ROUTE & BUS STOP IMPORTER');
  console.log('====================================================');

  const filePath = findDatasetPath();
  if (!filePath) {
    console.error('ERROR: Could not locate bus_stops_425.xlsx in data/ directory.');
    process.exit(1);
  }
  console.log(`Found actual route dataset at: ${filePath}`);

  // Read workbook using SheetJS
  const workbook = XLSX.readFile(filePath);
  console.log(`Workbook sheets found: ${workbook.SheetNames.join(', ')}`);

  // Parse all rows across all sheets or primary sheet
  let allRawRows = [];
  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });
    console.log(`Sheet "${sheetName}": read ${rows.length} rows.`);
    rows.forEach((r, idx) => {
      allRawRows.push({ ...r, _sheet: sheetName, _rowNum: idx + 1 });
    });
  }

  if (allRawRows.length === 0) {
    console.error('ERROR: No rows could be read from dataset.');
    process.exit(1);
  }

  // Connect to MongoDB
  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB.');

  try {
    // -----------------------------------------------------------------
    // STEP 1: Purge previous sample route data (Chamundi Express & Heritage Ring)
    // -----------------------------------------------------------------
    console.log('\n--- Step 1: Purging previous sample demo routes ---');
    const demoRoutes = await Route.find({
      $or: [
        { dataSource: 'demo' },
        { name: 'Chamundi Express (Demo)' },
        { name: 'Heritage Ring (Demo)' }
      ]
    });

    if (demoRoutes.length > 0) {
      const demoRouteIds = demoRoutes.map(r => r._id);
      await Stop.deleteMany({ route: { $in: demoRouteIds } });
      await Route.deleteMany({ _id: { $in: demoRouteIds } });
      console.log(`Purged ${demoRoutes.length} previous sample demo route(s) and their stops.`);
    } else {
      console.log('No previous sample demo routes to purge.');
    }

    // -----------------------------------------------------------------
    // STEP 2: Parse raw rows into normalized stops & routes
    // -----------------------------------------------------------------
    console.log('\n--- Step 2: Normalizing and validating dataset rows ---');

    const normalizedStops = [];
    let rowsSkipped = 0;

    for (const r of allRawRows) {
      // Find stop name
      const stopNameRaw = findColumn(r, [
        /^stopname$/, /^busstopname$/, /^busstop$/, /^stop$/, /^station$/, /^stationname$/, /^name$/
      ]) || r['Stop Name'] || r['stop_name'] || r['BUS_STOP_NAME'] || r['Bus Stop'] || r['Name'];

      // Find latitude
      const latRaw = findColumn(r, [
        /^latitude$/, /^lat$/, /^stoplat$/, /^y$/, /^lattitude$/
      ]) || r['Latitude'] || r['latitude'] || r['Lat'] || r['LAT'];

      // Find longitude
      const lonRaw = findColumn(r, [
        /^longitude$/, /^long$/, /^lng$/, /^lon$/, /^stoplon$/, /^stoplng$/, /^x$/
      ]) || r['Longitude'] || r['longitude'] || r['Long'] || r['Lng'] || r['LNG'];

      // Find Kannada name
      const knNameRaw = findColumn(r, [
        /^stopnamekannada$/, /^kannadaname$/, /^kannada$/, /^namekn$/, /^kn$/
      ]) || r['stop_name_kannada'] || r['NameKannada'] || r['name_kannada'] || r['Kannada'];

      // Find route assignment if any
      const routeRaw = findColumn(r, [
        /^routeid$/, /^routename$/, /^routenumber$/, /^routeno$/, /^route$/, /^line$/
      ]) || r['route_id'] || r['route_number'] || r['Route'] || r['Route_No'] || null;

      // Find sequence if any
      const seqRaw = findColumn(r, [
        /^stopsequence$/, /^sequence$/, /^stopseq$/, /^arrivalorder$/, /^seq$/, /^order$/, /^slno$/, /^sl$/
      ]) || r['stop_sequence'] || r['arrival_order'] || r['Sequence'] || r['Seq'] || null;

      const lat = parseFloat(latRaw);
      const lon = parseFloat(lonRaw);

      if (!stopNameRaw || isNaN(lat) || isNaN(lon) || lat < 10 || lat > 15 || lon < 74 || lon > 78) {
        // Skip invalid coordinates (Mysuru region is roughly lat 12.1-12.5, lon 76.4-76.8)
        rowsSkipped++;
        continue;
      }

      const stopName = String(stopNameRaw).trim();
      const nameKannada = lookupKannada(stopName, knNameRaw);

      normalizedStops.push({
        name: stopName,
        nameKannada,
        latitude: lat,
        longitude: lon,
        routeName: routeRaw ? String(routeRaw).trim() : null,
        sequence: seqRaw !== null && !isNaN(parseInt(seqRaw, 10)) ? parseInt(seqRaw, 10) : null,
        sheet: r._sheet,
        rowNum: r._rowNum
      });
    }

    console.log(`Parsed ${normalizedStops.length} valid bus stops (${rowsSkipped} rows skipped due to invalid coordinates/names).`);

    if (normalizedStops.length === 0) {
      console.error('ERROR: No valid coordinates could be extracted from dataset.');
      process.exit(1);
    }

    // -----------------------------------------------------------------
    // STEP 3: Create or update Route records
    // -----------------------------------------------------------------
    console.log('\n--- Step 3: Registering actual routes in MongoDB ---');

    // Group stops by route name
    const routeGroups = {};
    for (const s of normalizedStops) {
      const rKey = s.routeName || 'Mysuru City Transit Network';
      if (!routeGroups[rKey]) routeGroups[rKey] = [];
      routeGroups[rKey].push(s);
    }

    const createdRoutes = [];

    for (const [routeName, rawStopsList] of Object.entries(routeGroups)) {
      // Sort stops by sequence
      const stopsList = [...rawStopsList].sort((a, b) => {
        const seqA = a.sequence !== null ? a.sequence : 999;
        const seqB = b.sequence !== null ? b.sequence : 999;
        return seqA - seqB;
      });

      const startPoint = stopsList[0].name;
      const endPoint = stopsList[stopsList.length - 1].name;

      // Calculate approximate chainage along stops
      let totalMeters = 0;
      for (let i = 1; i < stopsList.length; i++) {
        totalMeters += haversineDistanceMeters(
          stopsList[i - 1].latitude,
          stopsList[i - 1].longitude,
          stopsList[i].latitude,
          stopsList[i].longitude
        );
      }

      let route = await Route.findOne({
        $or: [
          { name: routeName },
          { displayName: routeName }
        ]
      });

      const embeddedStops = stopsList.map(s => ({
        name: s.name,
        nameKannada: s.nameKannada,
        latitude: s.latitude,
        longitude: s.longitude
      }));

      const geometryCoordinates = stopsList.map(s => [s.longitude, s.latitude]);

      if (!route) {
        route = await Route.create({
          name: routeName,
          displayName: routeName,
          startPoint,
          endPoint,
          dataSource: 'real-depot',
          directionLabel: `${startPoint} to ${endPoint}`,
          provenanceNote: 'Actual Mysuru Transit Network Dataset',
          stopsPending: false,
          totalLengthMeters: Math.round(totalMeters),
          geometry: {
            type: 'LineString',
            coordinates: geometryCoordinates
          },
          stops: embeddedStops
        });
        console.log(`Created Route: "${route.name}" with ${embeddedStops.length} stops.`);
      } else {
        route.displayName = routeName;
        route.startPoint = startPoint;
        route.endPoint = endPoint;
        route.dataSource = 'real-depot';
        route.stopsPending = false;
        route.totalLengthMeters = Math.round(totalMeters);
        route.geometry = {
          type: 'LineString',
          coordinates: geometryCoordinates
        };
        route.stops = embeddedStops;
        await route.save();
        console.log(`Updated Route: "${route.name}" with ${embeddedStops.length} stops.`);
      }

      createdRoutes.push(route);

      // Populate Stop collection for this route
      await Stop.deleteMany({ route: route._id });
      let runningChainage = 0;
      const stopDocs = [];

      for (let i = 0; i < stopsList.length; i++) {
        const s = stopsList[i];
        if (i > 0) {
          runningChainage += haversineDistanceMeters(
            stopsList[i - 1].latitude,
            stopsList[i - 1].longitude,
            s.latitude,
            s.longitude
          );
        }

        stopDocs.push({
          route: route._id,
          name: s.name,
          nameKannada: s.nameKannada,
          location: {
            latitude: s.latitude,
            longitude: s.longitude
          },
          chainage: Math.round(runningChainage),
          snapDistanceMeters: 0,
          type: (i === 0 || i === stopsList.length - 1) ? 'terminus' : 'regular',
          confirmed: true,
          createdBy: 'system-dataset-import',
          source: 'csv-import'
        });
      }

      if (stopDocs.length > 0) {
        await Stop.insertMany(stopDocs, { ordered: false }).catch(() => {});
      }
    }

    // -----------------------------------------------------------------
    // STEP 4: Snap nearby stops to Route 1851 if Route 1851 exists
    // -----------------------------------------------------------------
    const route1851 = await Route.findOne({
      $or: [
        { name: 'Depot Route 1851 (Imported)' },
        { name: '1851' }
      ]
    });

    if (route1851 && route1851.geometry && route1851.geometry.vertices && route1851.geometry.vertices.length > 2) {
      console.log('\n--- Step 4: Aligning actual stops along Route 1851 corridor ---');
      const vertices = route1851.geometry.vertices;
      const corridorStops = [];

      for (const s of normalizedStops) {
        let minDist = Infinity;
        let bestChainage = 0;
        for (const v of vertices) {
          const d = haversineDistanceMeters(s.latitude, s.longitude, v.latitude, v.longitude);
          if (d < minDist) {
            minDist = d;
            bestChainage = v.chainageMeters;
          }
        }

        // Within 150m corridor of Route 1851
        if (minDist <= 150) {
          corridorStops.push({
            name: s.name,
            nameKannada: s.nameKannada,
            latitude: s.latitude,
            longitude: s.longitude,
            chainage: bestChainage,
            dist: minDist
          });
        }
      }

      corridorStops.sort((a, b) => a.chainage - b.chainage);

      if (corridorStops.length >= 2) {
        route1851.stops = corridorStops.map(s => ({
          name: s.name,
          nameKannada: s.nameKannada,
          latitude: s.latitude,
          longitude: s.longitude
        }));
        route1851.stopsPending = false;
        route1851.startPoint = corridorStops[0].name;
        route1851.endPoint = corridorStops[corridorStops.length - 1].name;
        await route1851.save();

        await Stop.deleteMany({ route: route1851._id });
        const r1851StopDocs = corridorStops.map((s, idx) => ({
          route: route1851._id,
          name: s.name,
          nameKannada: s.nameKannada,
          location: { latitude: s.latitude, longitude: s.longitude },
          chainage: Math.round(s.chainage),
          snapDistanceMeters: Math.round(s.dist),
          type: (idx === 0 || idx === corridorStops.length - 1) ? 'terminus' : 'regular',
          confirmed: true,
          createdBy: 'system-dataset-import',
          source: 'csv-import'
        }));
        await Stop.insertMany(r1851StopDocs, { ordered: false }).catch(() => {});
        console.log(`Successfully aligned ${corridorStops.length} actual bus stops along Route 1851!`);
      }
    }

    // -----------------------------------------------------------------
    // STEP 5: Re-assign active buses to actual routes
    // -----------------------------------------------------------------
    console.log('\n--- Step 5: Assigning fleet buses to actual routes ---');
    const primaryRoute = createdRoutes[0] || route1851;

    if (primaryRoute) {
      await Bus.updateMany(
        { busNumber: { $in: ['KA-09-F-1001', 'KA-09-F-1002', 'DEPOT-360'] } },
        { $set: { assignedRoute: primaryRoute._id, status: 'active' } }
      );
      console.log(`Assigned active fleet buses to Route: "${primaryRoute.displayName || primaryRoute.name}"`);
    }

    // Summary
    const totalStopsCount = await Stop.countDocuments();
    const totalRoutesCount = await Route.countDocuments();

    console.log('\n====================================================');
    console.log('ACTUAL ROUTE & STOP IMPORT SUMMARY');
    console.log('====================================================');
    console.log(`Source File:         ${filePath}`);
    console.log(`Total Rows Read:     ${allRawRows.length}`);
    console.log(`Active Routes:       ${totalRoutesCount}`);
    console.log(`Total Stored Stops:  ${totalStopsCount}`);
    console.log('Sample demo data successfully purged.');
    console.log('====================================================\n');

    return {
      success: true,
      routesCreated: createdRoutes.length,
      stopsImported: totalStopsCount
    };
  } catch (err) {
    console.error('ERROR during actual route import:', err);
    throw err;
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed.');
  }
}

if (require.main === module) {
  importActualRoutes().catch(console.error);
}

module.exports = { importActualRoutes };
