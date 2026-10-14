const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Bus = require('../models/Bus');
const Route = require('../models/Route');
const Trip = require('../models/Trip');
const LocationLog = require('../models/LocationLog');
const { excelSerialToDate } = require('../utils/geoCalculations');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

/**
 * Resolves path to depot data file
 */
function findDataFilePath() {
  const possiblePaths = [
    path.join(__dirname, '../../data/Data_01092026.xls'),
    path.join(__dirname, '../../data/Data 01092026.xls'),
    path.join(__dirname, '../../Data 01092026.xls'),
    path.join(__dirname, '../data/Data_01092026.xls'),
    path.join(process.cwd(), 'data/Data_01092026.xls'),
    path.join(process.cwd(), 'Data 01092026.xls'),
    path.join(process.cwd(), 'Data_01092026.xls')
  ];

  for (const p of possiblePaths) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * Main importer routine
 */
async function runImporter() {
  console.log('----------------------------------------------------');
  console.log('MYSORE YATRA - DEPOT TELEMETRY IMPORTER (WP2)');
  console.log('----------------------------------------------------');

  const filePath = findDataFilePath();
  if (!filePath) {
    console.error('ERROR: Could not find depot file Data_01092026.xls in data/ or root directory.');
    process.exit(1);
  }
  console.log(`Found depot file at: ${filePath}`);

  // Read workbook using SheetJS (supports binary BIFF8 XLS format)
  const workbook = XLSX.readFile(filePath);
  const targetSheetName = workbook.SheetNames.includes('Sheet1') ? 'Sheet1' : workbook.SheetNames[0];
  const worksheet = workbook.Sheets[targetSheetName];

  // Parse rows as raw objects
  const rawRows = XLSX.utils.sheet_to_json(worksheet, { raw: true });
  console.log(`Read ${rawRows.length} data rows from sheet "${targetSheetName}".`);

  // Connect to MongoDB
  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB.');

  try {
    // 1. Get or create Placeholder Route for 1851
    const routeIdDepot = '1851';
    let route = await Route.findOne({
      $or: [
        { name: `Depot Route ${routeIdDepot} (Imported)` },
        { name: routeIdDepot }
      ]
    });

    if (!route) {
      console.log(`Creating placeholder route for Depot Route ID ${routeIdDepot}...`);
      route = await Route.create({
        name: `Depot Route ${routeIdDepot} (Imported)`,
        startPoint: 'Depot Placeholder Origin (No stop list provided)',
        endPoint: 'Depot Placeholder Terminus (No stop list provided)',
        stops: [] // Strictly empty, depot provided no stops
      });
      console.log(`Created Route ${route._id} ("${route.name}")`);
    } else {
      console.log(`Using existing Route ${route._id} ("${route.name}")`);
    }

    // 2. Get or create Bus for Depot 360
    const busIdDepot = '360';
    const busNumber = `DEPOT-${busIdDepot}`;
    let bus = await Bus.findOne({ busNumber });
    if (!bus) {
      console.log(`Creating bus record for ${busNumber}...`);
      bus = await Bus.create({
        busNumber,
        assignedRoute: route._id,
        status: 'active',
        liveStatus: 'simulated'
      });
      console.log(`Created Bus ${bus._id} (${bus.busNumber})`);
    } else {
      console.log(`Using existing Bus ${bus._id} (${bus.busNumber})`);
    }

    // Parse all rows
    const parsedRows = [];
    let rowsRejected = 0;
    const rejectionReasons = [];

    const seenTimestamps = new Set();
    let duplicatesFlagged = 0;

    for (let i = 0; i < rawRows.length; i++) {
      const rowNum = i + 1; // 1-indexed source row number
      const rowObj = rawRows[i];

      const rawGpsTs = parseFloat(rowObj.gps_timestamp);
      const rawRecTs = parseFloat(rowObj.record_insert_time);
      const lat = parseFloat(rowObj.latitude);
      const lon = parseFloat(rowObj.longitude);
      const speed = parseFloat(rowObj.velocity);
      const heading = parseFloat(rowObj.direction_angle);
      const alt = parseFloat(rowObj.altitude);

      if (isNaN(rawGpsTs) || isNaN(lat) || isNaN(lon)) {
        rowsRejected++;
        rejectionReasons.push(`Row ${rowNum}: invalid coordinate or timestamp`);
        continue;
      }

      // Convert local Indian Standard Time (Asia/Kolkata UTC+05:30) to absolute UTC Date
      const deviceTimestamp = excelSerialToDate(rawGpsTs, 5.5);
      const serverReceiveTime = !isNaN(rawRecTs) ? excelSerialToDate(rawRecTs, 5.5) : new Date();

      const tMs = deviceTimestamp.getTime();
      let isDuplicate = false;
      if (seenTimestamps.has(tMs)) {
        isDuplicate = true;
        duplicatesFlagged++;
      } else {
        seenTimestamps.add(tMs);
      }

      parsedRows.push({
        sourceRowNumber: rowNum,
        rawDepotData: {
          bus_id: rowObj.bus_id,
          depot_id: rowObj.depot_id,
          vmu_id: rowObj.vmu_id,
          vmu_seq_no: rowObj.vmu_seq_no,
          schd_dt: rowObj.schd_dt,
          schedule_id: rowObj.schedule_id,
          route_id: rowObj.route_id,
          trip_no: rowObj.trip_no,
          track_satellite: rowObj.track_satellite,
          gprs_or_gsm_data: rowObj.gprs_or_gsm_data,
          direction: rowObj.direction || null,
          raw_velocity: rowObj.velocity,
          raw_direction_angle: rowObj.direction_angle,
          raw_gps_timestamp: rowObj.gps_timestamp,
          raw_record_insert_time: rowObj.record_insert_time
        },
        latitude: lat,
        longitude: lon,
        speed: !isNaN(speed) ? speed : 0,
        heading: !isNaN(heading) ? heading : 0,
        accuracy: null, // Depot file provides no accuracy column
        altitude: !isNaN(alt) ? alt : null,
        deviceTimestamp,
        serverReceiveTime,
        isDuplicate
      });
    }

    if (parsedRows.length === 0) {
      console.error('ERROR: No valid data rows could be parsed from depot file.');
      process.exit(1);
    }

    // Sort chronologically by deviceTimestamp
    parsedRows.sort((a, b) => a.deviceTimestamp.getTime() - b.deviceTimestamp.getTime());

    const tripStartTime = parsedRows[0].deviceTimestamp;
    const tripEndTime = parsedRows[parsedRows.length - 1].deviceTimestamp;

    // 3. Get or create Trip record
    const scheduleId = '1444';
    const tripNo = '1';
    const scheduleDate = '2026-09-01';

    let trip = await Trip.findOne({
      bus: bus._id,
      route: route._id,
      depotScheduleId: scheduleId,
      depotTripNo: tripNo,
      source: 'depot-import'
    });

    if (!trip) {
      console.log('Creating new imported Trip record...');
      trip = await Trip.create({
        bus: bus._id,
        route: route._id,
        source: 'depot-import',
        status: 'ended',
        startTime: tripStartTime,
        endTime: tripEndTime,
        depotScheduleId: scheduleId,
        depotTripNo: tripNo,
        depotScheduleDate: scheduleDate,
        rawDepotTripDetails: {
          bus_id: 360,
          depot_id: 3,
          vmu_id: 575,
          schedule_id: 1444,
          route_id: 1851,
          trip_no: 1,
          schd_dt: 46266
        },
        pingCount: parsedRows.length
      });
      console.log(`Created Trip record ${trip._id}`);
    } else {
      console.log(`Found existing Trip record ${trip._id} (ensuring idempotency)`);
      trip.startTime = tripStartTime;
      trip.endTime = tripEndTime;
      trip.pingCount = parsedRows.length;
      await trip.save();
    }

    // 4. Upsert LocationLog pings (idempotent: match on trip + sourceRowNumber)
    let rowsStored = 0;
    const bulkOps = parsedRows.map(item => ({
      updateOne: {
        filter: {
          trip: trip._id,
          sourceRowNumber: item.sourceRowNumber
        },
        update: {
          $setOnInsert: {
            bus: bus._id,
            route: route._id,
            trip: trip._id,
            latitude: item.latitude,
            longitude: item.longitude,
            speed: item.speed,
            heading: item.heading,
            accuracy: item.accuracy,
            altitude: item.altitude,
            deviceTimestamp: item.deviceTimestamp,
            serverReceiveTime: item.serverReceiveTime,
            source: 'depot-import',
            rawDepotData: item.rawDepotData,
            sourceRowNumber: item.sourceRowNumber,
            flags: {
              duplicateTimestamp: item.isDuplicate,
              outOfOrder: false,
              lowAccuracy: false,
              impossibleJump: false,
              usable: !item.isDuplicate
            }
          }
        },
        upsert: true
      }
    }));

    const bulkResult = await LocationLog.bulkWrite(bulkOps);
    rowsStored = (bulkResult.upsertedCount || 0) + (bulkResult.matchedCount || 0);

    const durationMinutes = ((tripEndTime.getTime() - tripStartTime.getTime()) / (1000 * 60)).toFixed(1);

    console.log('\n====================================================');
    console.log('DEPOT DATA IMPORT SUMMARY (Data_01092026.xls)');
    console.log('====================================================');
    console.log(`Rows Read:           ${rawRows.length}`);
    console.log(`Rows Stored:         ${rowsStored}`);
    console.log(`Duplicates Flagged:  ${duplicatesFlagged}`);
    console.log(`Rows Rejected:       ${rowsRejected}`);
    if (rejectionReasons.length > 0) {
      console.log('Rejection Details:');
      rejectionReasons.forEach(r => console.log('  - ' + r));
    }
    console.log('----------------------------------------------------');
    console.log(`Trip ID:             ${trip._id}`);
    console.log(`Bus:                 ${bus.busNumber}`);
    console.log(`Route:               ${route.name}`);
    console.log(`Start Time (UTC):    ${tripStartTime.toISOString()}`);
    console.log(`End Time (UTC):      ${tripEndTime.toISOString()}`);
    console.log(`Trip Duration:       ${durationMinutes} minutes`);
    console.log('====================================================\n');

    return {
      tripId: trip._id,
      rowsRead: rawRows.length,
      rowsStored,
      duplicatesFlagged,
      rowsRejected
    };

  } catch (err) {
    console.error('ERROR during depot import:', err);
    throw err;
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed.');
  }
}

if (require.main === module) {
  runImporter().catch(console.error);
}

module.exports = { runImporter };
