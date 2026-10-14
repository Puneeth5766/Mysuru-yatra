const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Trip = require('../models/Trip');
const { cleanTripInDatabase, CLEANING_VERSION } = require('../services/cleaningService');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

async function runCleaner() {
  console.log('----------------------------------------------------');
  console.log(`MYSORE YATRA - REPRODUCIBLE CLEANING PIPELINE (${CLEANING_VERSION})`);
  console.log('----------------------------------------------------');

  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB.');

  try {
    // Parse CLI arguments
    const args = process.argv.slice(2);
    const tripArgIndex = args.indexOf('--trip');
    let targetTripId = tripArgIndex !== -1 ? args[tripArgIndex + 1] : null;

    let tripsToClean = [];
    if (targetTripId) {
      const trip = await Trip.findById(targetTripId);
      if (!trip) {
        console.error(`ERROR: Trip ${targetTripId} not found.`);
        process.exit(1);
      }
      tripsToClean = [trip];
    } else {
      // Clean all trips (depot imports prioritized)
      tripsToClean = await Trip.find({}).sort({ createdAt: -1 });
    }

    if (tripsToClean.length === 0) {
      console.log('No trips found to process. Run the importer first: npm run import:depot');
      return;
    }

    console.log(`Found ${tripsToClean.length} trip(s) to process.\n`);

    for (const t of tripsToClean) {
      console.log(`Processing Trip: ${t._id} (Source: ${t.source}, Schedule: ${t.depotScheduleId || 'N/A'})...`);
      const result = await cleanTripInDatabase(t._id);

      if (!result) {
        console.log(`  -> Skipped (no telemetry pings found)`);
        continue;
      }

      const { summary, halts } = result;

      console.log('\n====================================================');
      console.log(`TRIP RESEARCH METRICS SUMMARY (${t._id})`);
      console.log('====================================================');
      console.log(`Cleaning Version:           ${CLEANING_VERSION}`);
      console.log(`Total Distance:             ${summary.totalDistanceKm} km`);
      console.log(`Total Duration:             ${(summary.totalDurationSeconds / 60).toFixed(1)} min (${summary.totalDurationSeconds} s)`);
      console.log(`Moving Time:                ${(summary.movingTimeSeconds / 60).toFixed(1)} min (${summary.movingTimeSeconds} s)`);
      console.log(`Total Halt Time:            ${(summary.haltTimeSeconds / 60).toFixed(1)} min (${summary.haltTimeSeconds} s)`);
      console.log(`  - In-Route Halt Time:     ${(summary.inRouteHaltTimeSeconds / 60).toFixed(1)} min (${summary.inRouteHaltTimeSeconds} s)`);
      console.log(`  - Terminus Layover Time:  ${(summary.terminusLayoverTimeSeconds / 60).toFixed(1)} min (${summary.terminusLayoverTimeSeconds} s)`);
      console.log(`Average Speed (Overall):    ${summary.avgSpeedKmh} km/h`);
      console.log(`Average Moving Speed:       ${summary.avgMovingSpeedKmh} km/h`);
      console.log(`Moving Speed Percentiles:`);
      console.log(`  - 10th Percentile (P10):  ${summary.percentiles.p10} km/h`);
      console.log(`  - 50th Percentile (P50):  ${summary.percentiles.p50} km/h (Median)`);
      console.log(`  - 90th Percentile (P90):  ${summary.percentiles.p90} km/h`);
      console.log(`Data Quality Counts:`);
      console.log(`  - Total Pings:            ${summary.qualityCounts.totalPings}`);
      console.log(`  - Usable Pings:           ${summary.qualityCounts.usablePings}`);
      console.log(`  - Duplicate Timestamps:   ${summary.qualityCounts.duplicateTimestamps}`);
      console.log(`  - Out-of-Order:           ${summary.qualityCounts.outOfOrder}`);
      console.log(`  - Low Accuracy:           ${summary.qualityCounts.lowAccuracy}`);
      console.log(`  - Impossible Jumps:       ${summary.qualityCounts.impossibleJumps}`);
      console.log(`Data Quality Score:         ${summary.dataQualityScore} / 100`);
      console.log('----------------------------------------------------');
      console.log(`Detected Halts Count:       ${halts.length}`);
      halts.forEach((h, hIdx) => {
        console.log(`  [Halt #${hIdx + 1}] ${(h.durationSeconds / 60).toFixed(1)} min (${h.durationSeconds}s) | ` +
          `Loc: (${h.latitude.toFixed(4)}, ${h.longitude.toFixed(4)}) | Type: ${h.layoverType}`);
      });
      console.log('====================================================\n');
    }

  } catch (err) {
    console.error('ERROR in cleaning pipeline:', err);
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed.');
  }
}

if (require.main === module) {
  runCleaner().catch(console.error);
}

module.exports = { runCleaner };
