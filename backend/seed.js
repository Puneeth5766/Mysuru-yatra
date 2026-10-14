const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '.env') });

const Route = require('./models/Route');
const Bus = require('./models/Bus');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

const demoRoutes = [
  {
    name: 'Chamundi Express (Demo)',
    displayName: 'Chamundi Express (Demo)',
    startPoint: 'Mysore Palace',
    endPoint: 'Chamundi Hill Temple',
    dataSource: 'demo',
    directionLabel: 'Outbound to Chamundi Hill',
    provenanceNote: 'Simulated demonstration route',
    stopsPending: false,
    stops: [
      { name: 'Mysore Palace', latitude: 12.3051, longitude: 76.6552 },
      { name: 'Exhibition Grounds', latitude: 12.3015, longitude: 76.6610 },
      { name: 'Mysore Zoo', latitude: 12.3022, longitude: 76.6668 },
      { name: 'Chamundi Foothills', latitude: 12.2880, longitude: 76.6710 },
      { name: 'Chamundi Hill Temple', latitude: 12.2724, longitude: 76.6710 }
    ]
  },
  {
    name: 'Heritage Ring (Demo)',
    displayName: 'Heritage Ring (Demo)',
    startPoint: 'City Bus Stand',
    endPoint: 'Infosys Campus',
    dataSource: 'demo',
    directionLabel: 'Northbound to Hebbal/Infosys',
    provenanceNote: 'Simulated demonstration route',
    stopsPending: false,
    stops: [
      { name: 'City Bus Stand', latitude: 12.3086, longitude: 76.6531 },
      { name: 'Mysore Railway Station', latitude: 12.3160, longitude: 76.6450 },
      { name: 'Yadavagiri Industrial Area', latitude: 12.3290, longitude: 76.6380 },
      { name: 'Hebbal Industrial Estate', latitude: 12.3550, longitude: 76.6150 },
      { name: 'Infosys Campus Gate 1', latitude: 12.3680, longitude: 76.5960 }
    ]
  }
];

async function seed() {
  console.log('----------------------------------------------------');
  console.log('MYSORE YATRA - DATABASE DEMO SEEDER');
  console.log('----------------------------------------------------');

  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB.');

  try {
    for (const rData of demoRoutes) {
      let route = await Route.findOne({ name: rData.name });
      if (!route) {
        route = await Route.create(rData);
        console.log(`Created demo route: ${route.name}`);
      } else {
        route.dataSource = 'demo';
        route.displayName = rData.displayName;
        route.provenanceNote = rData.provenanceNote;
        route.stopsPending = false;
        await route.save();
        console.log(`Updated demo route: ${route.name}`);
      }
    }

    const r1 = await Route.findOne({ name: 'Chamundi Express (Demo)' });
    const r2 = await Route.findOne({ name: 'Heritage Ring (Demo)' });

    const demoBuses = [
      {
        busNumber: 'KA-09-F-1001',
        assignedRoute: r1 ? r1._id : null,
        status: 'active',
        liveStatus: 'simulated'
      },
      {
        busNumber: 'KA-09-F-1002',
        assignedRoute: r2 ? r2._id : null,
        status: 'active',
        liveStatus: 'simulated'
      },
      {
        busNumber: 'KA-09-F-1003',
        assignedRoute: null,
        status: 'inactive',
        liveStatus: 'simulated'
      }
    ];

    for (const bData of demoBuses) {
      let bus = await Bus.findOne({ busNumber: bData.busNumber });
      if (!bus) {
        bus = await Bus.create(bData);
        console.log(`Created demo bus: ${bus.busNumber}`);
      } else {
        bus.status = bData.status;
        if (bData.assignedRoute) bus.assignedRoute = bData.assignedRoute;
        await bus.save();
        console.log(`Updated demo bus: ${bus.busNumber}`);
      }
    }

    // Ensure Route 1851 is marked real-depot
    const route1851 = await Route.findOne({
      $or: [
        { name: 'Depot Route 1851 (Imported)' },
        { name: '1851' }
      ]
    });
    if (route1851) {
      route1851.dataSource = 'real-depot';
      route1851.displayName = 'Route 1851 (name pending)';
      route1851.directionLabel = 'outbound, recorded';
      route1851.provenanceNote = 'Recorded GPS trip, 1 Sep 2026';
      await route1851.save();
      console.log('Marked Route 1851 as real-depot.');
    }

    console.log('Database seeded successfully.');
  } catch (err) {
    console.error('Seeding error:', err);
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed.');
  }
}

if (require.main === module) {
  seed().catch(console.error);
}

module.exports = seed;
