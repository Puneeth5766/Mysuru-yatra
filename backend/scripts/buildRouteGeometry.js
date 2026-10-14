const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const { buildRoute1851Geometry, GEOMETRY_VERSION } = require('../services/routeBuilderService');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

async function main() {
  console.log('----------------------------------------------------');
  console.log(`MYSORE YATRA - ROUTE 1851 GEOMETRY BUILDER (${GEOMETRY_VERSION})`);
  console.log('----------------------------------------------------');

  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB.');

  try {
    const result = await buildRoute1851Geometry();
    const { route, vertices, pointCountBefore, pointCountAfter, totalLengthMeters, cleanedTripDistanceMeters, variancePercent } = result;

    const startV = vertices[0];
    const endV = vertices[vertices.length - 1];

    console.log('\n====================================================');
    console.log('ROUTE 1851 GEOMETRY GENERATION SUMMARY');
    console.log('====================================================');
    console.log(`Route ID:               ${route._id}`);
    console.log(`Route Name:             ${route.name}`);
    console.log(`Display Name:           ${route.displayName}`);
    console.log(`Data Source:            ${route.dataSource}`);
    console.log(`Direction Label:        ${route.directionLabel}`);
    console.log(`Provenance:             ${route.provenanceNote}`);
    console.log(`Stops Pending:          ${route.stopsPending}`);
    console.log('----------------------------------------------------');
    console.log(`Raw Usable Pings:       ${pointCountBefore}`);
    console.log(`Simplified Vertices:    ${pointCountAfter}`);
    console.log(`Compression Ratio:      ${((1 - pointCountAfter / pointCountBefore) * 100).toFixed(1)}% reduction`);
    console.log(`Total Route Length:     ${(totalLengthMeters / 1000).toFixed(2)} km (${totalLengthMeters.toFixed(1)} m)`);
    console.log(`Cleaned Trip Distance:  ${(cleanedTripDistanceMeters / 1000).toFixed(2)} km (${cleanedTripDistanceMeters.toFixed(1)} m)`);
    console.log(`Length Variance:        ${variancePercent.toFixed(3)}% (Threshold: <= 2.0%)`);
    console.log(`Start Vertex:           (${startV.latitude.toFixed(6)}, ${startV.longitude.toFixed(6)}) [0.0m]`);
    console.log(`Terminus Vertex:        (${endV.latitude.toFixed(6)}, ${endV.longitude.toFixed(6)}) [${endV.chainageMeters.toFixed(1)}m]`);
    console.log('====================================================\n');

  } catch (err) {
    console.error('ERROR building route geometry:', err.message);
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
