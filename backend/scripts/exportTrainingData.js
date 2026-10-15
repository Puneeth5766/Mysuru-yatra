const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Trip = require('../models/Trip');
const LocationLog = require('../models/LocationLog');
const Route = require('../models/Route');
const Stop = require('../models/Stop');
const { projectPointToLine } = require('../utils/routeGeometry');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';
const OUTPUT_DIR = path.join(__dirname, '../../ml_service/data');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'training_trips.csv');

/**
 * Exports cleaned trip telemetry and segment traversals into a standardized
 * research CSV dataset ready for ML training.
 */
async function exportTrainingData() {
  console.log('----------------------------------------------------');
  console.log('MYSORE YATRA - RESEARCH DATASET EXPORTER FOR ML (WP5)');
  console.log('----------------------------------------------------');

  const wasDisconnected = mongoose.connection.readyState === 0;
  if (wasDisconnected) {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB.');
  }

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  try {
    const route = await Route.findOne({ dataSource: 'real-depot' });
    if (!route || !route.geometry || !route.geometry.vertices) {
      throw new Error('Real depot route or geometry not found. Run WP3 build scripts first.');
    }

    const vertices = route.geometry.vertices;
    const confirmedStops = await Stop.find({ route: route._id, confirmed: true }).sort({ chainage: 1 });
    const routeHalts = route.profile?.halts || [];

    // Find all cleaned trips
    const trips = await Trip.find({ route: route._id, cleaningVersion: { $ne: null } });
    console.log(`Found ${trips.length} cleaned trip(s) for export.`);

    if (trips.length === 0) {
      throw new Error('No cleaned trips found to export.');
    }

    const rows = [];
    // CSV Header
    rows.push([
      'segment_id',
      'trip_id',
      'route_id',
      'start_chainage_m',
      'end_chainage_m',
      'distance_m',
      'distance_km',
      'stop_count',
      'in_route_halts',
      'halt_duration_s',
      'moving_duration_s',
      'actual_travel_seconds',
      'actual_travel_minutes',
      'avg_moving_speed_kmh',
      'recent_speed_kmh',
      'hour_of_day',
      'day_of_week'
    ].join(','));

    let segmentCount = 0;

    for (const trip of trips) {
      const pings = await LocationLog.find({
        trip: trip._id,
        'flags.usable': true
      }).sort({ deviceTimestamp: 1 });

      console.log(`Processing Trip ${trip._id}: ${pings.length} usable pings.`);

      // Annotate each ping with chainage along route
      const annotatedPings = [];
      for (const p of pings) {
        const match = projectPointToLine({ latitude: p.latitude, longitude: p.longitude }, vertices);
        annotatedPings.push({
          timestamp: new Date(p.deviceTimestamp).getTime(),
          date: new Date(p.deviceTimestamp),
          speed: p.speed,
          chainage: match.alongRouteDistanceMeters,
          motionState: p.metrics?.motionState || 'moving'
        });
      }

      // Generate segment observations across sliding distance windows:
      // (e.g. 500m, 1000m, 2000m, 3000m, 5000m, and stop-to-stop intervals)
      const stepIntervals = [500, 1000, 1500, 2000, 3000, 4000, 5000];

      for (let i = 0; i < annotatedPings.length - 1; i++) {
        const pStart = annotatedPings[i];

        for (let j = i + 1; j < annotatedPings.length; j++) {
          const pEnd = annotatedPings[j];
          const distMeters = pEnd.chainage - pStart.chainage;

          // Skip negative or tiny movement
          if (distMeters < 250) continue;

          // Check if distance matches one of our target step increments (+/- 100m)
          const matchesStep = stepIntervals.some(step => Math.abs(distMeters - step) < 120);
          if (!matchesStep && distMeters > 5000) break; // limit combinatorics
          if (!matchesStep) continue;

          const travelSeconds = Math.max(1, (pEnd.timestamp - pStart.timestamp) / 1000);

          // Calculate halts within this segment
          const segmentPings = annotatedPings.slice(i, j + 1);
          let haltSeconds = 0;
          let movingSeconds = 0;
          for (let k = 0; k < segmentPings.length - 1; k++) {
            const dt = (segmentPings[k + 1].timestamp - segmentPings[k].timestamp) / 1000;
            if (segmentPings[k].motionState === 'stationary' || segmentPings[k].speed < 5) {
              haltSeconds += dt;
            } else {
              movingSeconds += dt;
            }
          }

          // Count intermediate stops
          const stopCount = confirmedStops.filter(
            s => s.chainage > pStart.chainage + 30 && s.chainage < pEnd.chainage - 30
          ).length;

          // Count in-route traffic halts
          const inRouteHalts = routeHalts.filter(
            h => h.chainageMeters > pStart.chainage && h.chainageMeters < pEnd.chainage
          ).length;

          const avgSpeed = movingSeconds > 0
            ? Math.round(((distMeters / 1000) / (movingSeconds / 3600)) * 10) / 10
            : Math.round(((distMeters / 1000) / (travelSeconds / 3600)) * 10) / 10;

          const recentSpeed = Math.round(pStart.speed * 10) / 10;
          const hourOfDay = pStart.date.getUTCHours();
          const dayOfWeek = pStart.date.getUTCDay();

          rows.push([
            `seg_${segmentCount++}`,
            trip._id.toString(),
            route._id.toString(),
            Math.round(pStart.chainage * 10) / 10,
            Math.round(pEnd.chainage * 10) / 10,
            Math.round(distMeters * 10) / 10,
            Math.round((distMeters / 1000) * 100) / 100,
            stopCount,
            inRouteHalts,
            Math.round(haltSeconds),
            Math.round(movingSeconds),
            Math.round(travelSeconds),
            Math.round((travelSeconds / 60) * 10) / 10,
            avgSpeed,
            recentSpeed,
            hourOfDay,
            dayOfWeek
          ].join(','));
        }
      }
    }

    fs.writeFileSync(OUTPUT_FILE, rows.join('\n'), 'utf-8');

    console.log('\n====================================================');
    console.log('RESEARCH DATASET EXPORT COMPLETE');
    console.log('====================================================');
    console.log(`Saved To:           ${OUTPUT_FILE}`);
    console.log(`Total Observations: ${segmentCount} segment samples`);
    console.log(`Columns:            ${rows[0].split(',').length}`);
    console.log('Ready for ML model training.');
    console.log('====================================================\n');

    return { filePath: OUTPUT_FILE, count: segmentCount };
  } catch (err) {
    console.error('ERROR exporting training data:', err.message);
    throw err;
  } finally {
    if (wasDisconnected) {
      await mongoose.disconnect();
      console.log('Database connection closed.');
    }
  }
}

if (require.main === module) {
  exportTrainingData()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = exportTrainingData;
