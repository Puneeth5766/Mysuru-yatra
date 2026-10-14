const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const { buildRouteProfile, PROFILE_VERSION } = require('../services/routeProfileService');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

async function main() {
  console.log('----------------------------------------------------');
  console.log(`MYSORE YATRA - ROUTE 1851 PROFILE BUILDER (${PROFILE_VERSION})`);
  console.log('----------------------------------------------------');

  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB.');

  try {
    const result = await buildRouteProfile();
    const { route, profile, binsCount, haltsCount, tripsCount } = result;

    console.log('\n====================================================');
    console.log('ROUTE 1851 SPEED & HALT PROFILE SUMMARY');
    console.log('====================================================');
    console.log(`Route:                  ${route.displayName || route.name}`);
    console.log(`Profile Version:        ${profile.version}`);
    console.log(`Bin Width:              ${profile.binSizeMeters} meters`);
    console.log(`Total Bins:             ${binsCount}`);
    console.log(`Trips Contributed:      ${tripsCount}`);
    console.log(`Date Range:             ${profile.dateRange.start.toISOString().slice(0, 10)} to ${profile.dateRange.end.toISOString().slice(0, 10)}`);
    console.log('----------------------------------------------------');
    console.log(`Detected In-Route Halts along Route: ${haltsCount}`);
    profile.halts.forEach((h, idx) => {
      console.log(`  [Halt #${idx + 1}] at ${(h.chainageMeters / 1000).toFixed(2)} km (${h.chainageMeters}m) | ` +
        `Avg Duration: ${(h.avgDurationSeconds / 60).toFixed(1)} min (${h.avgDurationSeconds}s) | Sample Trips: ${h.sampleCount}`);
    });
    console.log('----------------------------------------------------');
    console.log('Sample Bins Preview (First 5):');
    profile.bins.slice(0, 5).forEach(b => {
      console.log(`  Bin #${b.binIndex} (${(b.startChainageMeters / 1000).toFixed(2)}-${(b.endChainageMeters / 1000).toFixed(2)} km): ` +
        `P50: ${b.medianSpeedKmh} km/h | Mean: ${b.meanSpeedKmh} km/h | P10: ${b.p10SpeedKmh} | P90: ${b.p90SpeedKmh} | ` +
        `Samples: ${b.sampleCount} (Low Conf: ${b.lowConfidence})`);
    });
    console.log('====================================================\n');

  } catch (err) {
    console.error('ERROR building route profile:', err.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed.');
  }
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = main;
