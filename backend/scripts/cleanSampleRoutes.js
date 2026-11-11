const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Route = require('../models/Route');
const Stop = require('../models/Stop');
const Bus = require('../models/Bus');
const Driver = require('../models/Driver');
const Trip = require('../models/Trip');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

/**
 * Clean up previous sample/demo route data:
 * - Purges 'Chamundi Express (Demo)' and 'Heritage Ring (Demo)'
 * - Purges any route with dataSource === 'demo'
 * - Cleans associated Stop documents
 * - Uncouples or reassigns assigned buses and drivers
 * - Strictly PRESERVES Route 1851 (real-depot GPS recorded data)
 */
async function cleanSampleRoutes() {
  console.log('====================================================');
  console.log('MYSORE YATRA - SAMPLE ROUTE DATA CLEANUP');
  console.log('====================================================');

  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB.');

  try {
    // 1. Identify sample/demo routes to remove
    const demoRoutes = await Route.find({
      $or: [
        { dataSource: 'demo' },
        { name: 'Chamundi Express (Demo)' },
        { name: 'Heritage Ring (Demo)' }
      ]
    });

    if (demoRoutes.length === 0) {
      console.log('No sample demo routes found in database.');
    } else {
      console.log(`Found ${demoRoutes.length} sample demo route(s) to remove:`);
      demoRoutes.forEach(r => console.log(`  - [ID: ${r._id}] "${r.name}" (${r.displayName || 'No display name'})`));

      const demoRouteIds = demoRoutes.map(r => r._id);

      // 2. Remove associated Stop documents from Stop collection
      const stopDeleteResult = await Stop.deleteMany({ route: { $in: demoRouteIds } });
      console.log(`Removed ${stopDeleteResult.deletedCount || 0} associated stop(s) from Stop collection.`);

      // 3. Locate Route 1851 to re-assign fleet if needed
      const realRoute = await Route.findOne({
        $or: [
          { name: 'Depot Route 1851 (Imported)' },
          { name: '1851' },
          { dataSource: 'real-depot' }
        ]
      });

      // 4. Update buses assigned to demo routes
      const busUpdateResult = await Bus.updateMany(
        { assignedRoute: { $in: demoRouteIds } },
        { $set: { assignedRoute: realRoute ? realRoute._id : null } }
      );
      console.log(`Updated ${busUpdateResult.modifiedCount || 0} bus(es) formerly assigned to demo routes.`);

      // 5. Update drivers assigned to demo routes
      const driverUpdateResult = await Driver.updateMany(
        { assignedRoute: { $in: demoRouteIds } },
        { $set: { assignedRoute: realRoute ? realRoute._id : null } }
      );
      console.log(`Updated ${driverUpdateResult.modifiedCount || 0} driver(s) formerly assigned to demo routes.`);

      // 6. Delete simulated/demo trips associated with demo routes
      const tripDeleteResult = await Trip.deleteMany({
        route: { $in: demoRouteIds },
        source: { $ne: 'depot-import' }
      });
      console.log(`Removed ${tripDeleteResult.deletedCount || 0} demo trip record(s).`);

      // 7. Delete the demo routes
      const routeDeleteResult = await Route.deleteMany({ _id: { $in: demoRouteIds } });
      console.log(`Deleted ${routeDeleteResult.deletedCount || 0} demo route(s) from Route collection.`);
    }

    // 8. Verify Route 1851 status
    const route1851 = await Route.findOne({
      $or: [
        { name: 'Depot Route 1851 (Imported)' },
        { name: '1851' },
        { dataSource: 'real-depot' }
      ]
    });
    if (route1851) {
      console.log(`\nVerified: Route 1851 is intact (ID: ${route1851._id}, Name: "${route1851.name}", Source: "${route1851.dataSource}").`);
    } else {
      console.log('\nNotice: Route 1851 not yet imported. Run "npm run import:depot" to load real depot telemetry.');
    }

    console.log('====================================================');
    console.log('SAMPLE ROUTE DATA CLEANUP COMPLETE');
    console.log('====================================================\n');

    return { success: true };
  } catch (err) {
    console.error('ERROR during sample route cleanup:', err);
    throw err;
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed.');
  }
}

if (require.main === module) {
  cleanSampleRoutes().catch(console.error);
}

module.exports = { cleanSampleRoutes };
