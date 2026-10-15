const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '.env') });

const Route = require('./models/Route');
const Bus = require('./models/Bus');
const Driver = require('./models/Driver');
const Alert = require('./models/Alert');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

const demoDrivers = [
  {
    name: 'Ramesh Gowda',
    nameKannada: 'ರಮೇಶ್ ಗೌಡ',
    badgeNumber: 'DRV-1001',
    phone: '+91 98450 12345',
    licenseNumber: 'KA-09-2016-0041234',
    shift: 'morning',
    status: 'assigned',
    experienceYears: 8,
    emergencyContact: '+91 98450 54321',
    notes: 'Senior driver, Mysore Palace & Chamundi route specialist.'
  },
  {
    name: 'Manjunath K',
    nameKannada: 'ಮಂಜುನಾಥ್ ಕೆ',
    badgeNumber: 'DRV-1002',
    phone: '+91 98451 23456',
    licenseNumber: 'KA-09-2018-0052345',
    shift: 'general',
    status: 'assigned',
    experienceYears: 6,
    emergencyContact: '+91 98451 65432',
    notes: 'Regular driver for Heritage Ring and Hebbal tech corridor.'
  },
  {
    name: 'Suresh Kumar',
    nameKannada: 'ಸುರೇಶ್ ಕುಮಾರ್',
    badgeNumber: 'DRV-1003',
    phone: '+91 98452 34567',
    licenseNumber: 'KA-09-2015-0031245',
    shift: 'evening',
    status: 'available',
    experienceYears: 10,
    emergencyContact: '+91 98452 76543',
    notes: 'Available for evening peak relief and reserve fleet.'
  },
  {
    name: 'Shivanna M',
    nameKannada: 'ಶಿವಣ್ಣ ಎಂ',
    badgeNumber: 'DRV-1004',
    phone: '+91 98453 45678',
    licenseNumber: 'KA-09-2019-0063456',
    shift: 'night',
    status: 'available',
    experienceYears: 4,
    emergencyContact: '+91 98453 87654',
    notes: 'Night shift driver for inter-city feeder connection.'
  },
  {
    name: 'Venkatesh B',
    nameKannada: 'ವೆಂಕಟೇಶ್ ಬಿ',
    badgeNumber: 'DRV-1005',
    phone: '+91 98454 56789',
    licenseNumber: 'KA-09-2020-0074567',
    shift: 'morning',
    status: 'off-duty',
    experienceYears: 3,
    emergencyContact: '+91 98454 98765',
    notes: 'Scheduled rest day / off-duty roster.'
  }
];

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
      { name: 'Mysore Palace', nameKannada: 'ಮೈಸೂರು ಅರಮನೆ', latitude: 12.3051, longitude: 76.6552 },
      { name: 'Exhibition Grounds', nameKannada: 'ದಸರಾ ವಸ್ತುಪ್ರದರ್ಶನ ಮೈದಾನ', latitude: 12.3015, longitude: 76.6610 },
      { name: 'Mysore Zoo', nameKannada: 'ಶ್ರೀ ಚಾಮರಾಜೇಂದ್ರ ಮೃಗಾಲಯ', latitude: 12.3022, longitude: 76.6668 },
      { name: 'Chamundi Foothills', nameKannada: 'ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ತಪ್ಪಲು', latitude: 12.2880, longitude: 76.6710 },
      { name: 'Chamundi Hill Temple', nameKannada: 'ಶ್ರೀ ಚಾಮುಂಡೇಶ್ವರಿ ದೇವಾಲಯ', latitude: 12.2724, longitude: 76.6710 }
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
      { name: 'City Bus Stand', nameKannada: 'ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣ (CBS)', latitude: 12.3086, longitude: 76.6531 },
      { name: 'Mysore Railway Station', nameKannada: 'ಮೈಸೂರು ರೈಲ್ವೆ ನಿಲ್ದಾಣ', latitude: 12.3160, longitude: 76.6450 },
      { name: 'Yadavagiri Industrial Area', nameKannada: 'ಯಾದವಗಿರಿ ಕೈಗಾರಿಕಾ ಪ್ರದೇಶ', latitude: 12.3290, longitude: 76.6380 },
      { name: 'Hebbal Industrial Estate', nameKannada: 'ಹೆಬ್ಬಾಳ ಇಂಡಸ್ಟ್ರಿಯಲ್ ಎಸ್ಟೇಟ್', latitude: 12.3550, longitude: 76.6150 },
      { name: 'Infosys Campus Gate 1', nameKannada: 'ಇನ್ಫೋಸಿಸ್ ಕ್ಯಾಂಪಸ್ ಗೇಟ್ 1', latitude: 12.3680, longitude: 76.5960 }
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

    // Seed Demo Drivers (WP8)
    const bus1 = await Bus.findOne({ busNumber: 'KA-09-F-1001' });
    const bus2 = await Bus.findOne({ busNumber: 'KA-09-F-1002' });

    for (const dData of demoDrivers) {
      let driver = await Driver.findOne({ badgeNumber: dData.badgeNumber });
      let assignedBus = null;
      let assignedRoute = null;

      if (dData.badgeNumber === 'DRV-1001' && bus1) {
        assignedBus = bus1._id;
        assignedRoute = bus1.assignedRoute;
      } else if (dData.badgeNumber === 'DRV-1002' && bus2) {
        assignedBus = bus2._id;
        assignedRoute = bus2.assignedRoute;
      }

      if (!driver) {
        driver = await Driver.create({
          ...dData,
          assignedBus,
          assignedRoute
        });
        console.log(`Created demo driver: ${driver.name} (${driver.badgeNumber})`);
      } else {
        driver.name = dData.name;
        driver.nameKannada = dData.nameKannada;
        driver.phone = dData.phone;
        driver.shift = dData.shift;
        if (assignedBus) {
          driver.assignedBus = assignedBus;
          driver.assignedRoute = assignedRoute;
          driver.status = 'assigned';
        }
        await driver.save();
        console.log(`Updated demo driver: ${driver.name} (${driver.badgeNumber})`);
      }

      // Link bus back to driver
      if (assignedBus) {
        await Bus.findByIdAndUpdate(assignedBus, { assignedDriver: driver._id });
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

    // Seed initial service alerts for Mysuru if none exist
    const alertCount = await Alert.countDocuments();
    if (alertCount === 0) {
      await Alert.create([
        {
          title: 'Dasara Festival Special Services',
          titleKn: 'ದಸರಾ ಹಬ್ಬದ ವಿಶೇಷ ಬಸ್ ಸೇವೆಗಳು',
          description: 'Special high-frequency electric bus shuttles operating between City Bus Stand and Chamundi Hill Temple until 11:00 PM.',
          descriptionKn: 'ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣ ಮತ್ತು ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ನಡುವೆ ರಾತ್ರಿ 11:00 ರವರೆಗೆ ಹೆಚ್ಚುವರಿ ವಿದ್ಯುತ್ ಬಸ್ ಸೇವೆಗಳು ಲಭ್ಯವಿದೆ.',
          severity: 'info',
          category: 'festival_special',
          active: true,
          createdBy: 'admin'
        },
        {
          title: 'Traffic Diversion near KR Circle',
          titleKn: 'ಕೆ.ಆರ್. ವೃತ್ತದ ಬಳಿ ಸಂಚಾರ ಮಾರ್ಗ ಬದಲಾವಣೆ',
          description: 'Heritage Ring buses will divert via Sayyaji Rao Road due to smart-city pavement work near Mysore Palace North Gate.',
          descriptionKn: 'ಅರಮನೆ ಉತ್ತರ ದ್ವಾರದ ಬಳಿ ಸ್ಮಾರ್ಟ್ ಸಿಟಿ ಕಾಮಗಾರಿಯ ಕಾರಣ ಹೆರಿಟೇಜ್ ರಿಂಗ್ ಬಸ್‌ಗಳು ಸಯ್ಯಾಜಿ ರಾವ್ ರಸ್ತೆ ಮೂಲಕ ಸಂಚರಿಸಲಿವೆ.',
          severity: 'warning',
          category: 'diversion',
          active: true,
          createdBy: 'admin'
        }
      ]);
      console.log('Seeded initial Mysuru service alerts.');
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
