const Bus = require('../models/Bus');
const Driver = require('../models/Driver');
const Trip = require('../models/Trip');
const Booking = require('../models/Booking');
const Alert = require('../models/Alert');
const Route = require('../models/Route');
const Stop = require('../models/Stop');

/**
 * Escapes a cell value for RFC 4180 CSV compliance.
 */
function escapeCSV(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Converts an array of objects to CSV with headers and UTF-8 BOM.
 */
function toCSV(headers, rows) {
  const BOM = '\uFEFF'; // UTF-8 Byte Order Mark for Excel Kannada compatibility
  const headerLine = headers.map(h => escapeCSV(h.label)).join(',');
  const rowLines = rows.map(row => {
    return headers.map(h => escapeCSV(typeof h.value === 'function' ? h.value(row) : row[h.key])).join(',');
  });
  return BOM + [headerLine, ...rowLines].join('\r\n');
}

/**
 * Return summary of exportable datasets with live counts.
 */
exports.getExportSummary = async (req, res) => {
  try {
    const [busCount, driverCount, tripCount, bookingCount, alertCount, routeCount] = await Promise.all([
      Bus.countDocuments(),
      Driver.countDocuments(),
      Trip.countDocuments(),
      Booking.countDocuments(),
      Alert.countDocuments(),
      Route.countDocuments()
    ]);

    res.status(200).json({
      timestamp: new Date(),
      datasets: [
        {
          type: 'fleet',
          name: 'Fleet & Vehicle Telemetry',
          description: 'All registered buses, operating modes (live/simulated/offline), assigned routes, drivers, and speed.',
          count: busCount,
          formats: ['csv', 'json']
        },
        {
          type: 'drivers',
          name: 'Driver Roster & Shift Assignments',
          description: 'Official drivers, badges, phone numbers, shifts, duty statuses, and assigned vehicles.',
          count: driverCount,
          formats: ['csv', 'json']
        },
        {
          type: 'trips',
          name: 'Driver Phone & Telemetry Trips',
          description: 'Audit log of driver sessions, ping ingestion volumes, durations, and completion statuses.',
          count: tripCount,
          formats: ['csv', 'json']
        },
        {
          type: 'bookings',
          name: 'Passenger Manifest & Fare Revenue',
          description: 'Ticket bookings, QR references, distance-based fares, passenger contacts, and validation timestamps.',
          count: bookingCount,
          formats: ['csv', 'json']
        },
        {
          type: 'alerts',
          name: 'Service Alerts & Advisories Log',
          description: 'Bilingual Kannada & English service advisories, festival shuttles, and traffic diversions.',
          count: alertCount,
          formats: ['csv', 'json']
        },
        {
          type: 'stops',
          name: 'Transit Stops Inventory',
          description: 'All mapped transit stops, English and Kannada landmark names, coordinates, and chainage.',
          count: routeCount,
          formats: ['csv', 'json']
        }
      ]
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to get export summary', error: error.message });
  }
};

/**
 * Export specific dataset in CSV or JSON format.
 */
exports.exportData = async (req, res) => {
  try {
    const { type } = req.params;
    const format = (req.query.format || 'csv').toLowerCase();
    const dateStr = new Date().toISOString().slice(0, 10);

    let filename = `mysuru_yatra_${type}_${dateStr}.${format === 'json' ? 'json' : 'csv'}`;
    let data = [];
    let headers = [];

    switch (type) {
      case 'fleet': {
        data = await Bus.find()
          .populate('assignedRoute', 'name displayName dataSource')
          .populate('assignedDriver', 'name badgeNumber phone shift status')
          .sort({ busNumber: 1 });

        headers = [
          { label: 'Bus Unit ID', key: 'busNumber' },
          { label: 'Capacity (Seats)', key: 'capacity' },
          { label: 'Operating Mode', key: 'liveStatus' },
          { label: 'Registration Status', key: 'status' },
          { label: 'Assigned Route', value: b => b.assignedRoute?.displayName || b.assignedRoute?.name || 'Unassigned' },
          { label: 'Route Type', value: b => b.assignedRoute?.dataSource || '—' },
          { label: 'Assigned Driver Name', value: b => b.assignedDriver?.name || 'Unassigned' },
          { label: 'Driver Badge Number', value: b => b.assignedDriver?.badgeNumber || '—' },
          { label: 'Driver Phone', value: b => b.assignedDriver?.phone || '—' },
          { label: 'Driver Shift', value: b => b.assignedDriver?.shift || '—' },
          { label: 'Current Speed (km/h)', value: b => b.currentLocation?.speed !== undefined ? b.currentLocation.speed : '0' },
          { label: 'Bearing (deg)', value: b => b.currentLocation?.bearing !== undefined ? b.currentLocation.bearing : '0' },
          { label: 'Current Latitude', value: b => b.currentLocation?.latitude || '' },
          { label: 'Current Longitude', value: b => b.currentLocation?.longitude || '' },
          { label: 'Driver Access Code Active', value: b => b.hasDriverCode ? 'YES' : 'NO' },
          { label: 'Last Ping Update', value: b => b.currentLocation?.updatedAt ? new Date(b.currentLocation.updatedAt).toISOString() : 'Never' }
        ];
        break;
      }

      case 'drivers': {
        data = await Driver.find()
          .populate('assignedBus', 'busNumber status liveStatus')
          .populate('assignedRoute', 'name displayName')
          .sort({ badgeNumber: 1 });

        headers = [
          { label: 'Badge Number', key: 'badgeNumber' },
          { label: 'Driver Name (EN)', key: 'name' },
          { label: 'Driver Name (KN)', key: 'nameKannada' },
          { label: 'Phone Number', key: 'phone' },
          { label: 'Driving License', key: 'licenseNumber' },
          { label: 'Shift', key: 'shift' },
          { label: 'Duty Status', key: 'status' },
          { label: 'Assigned Bus Number', value: d => d.assignedBus?.busNumber || 'None' },
          { label: 'Assigned Route', value: d => d.assignedRoute?.displayName || d.assignedRoute?.name || 'None' },
          { label: 'Experience (Years)', key: 'experienceYears' },
          { label: 'Emergency Contact', key: 'emergencyContact' },
          { label: 'Created At', value: d => d.createdAt ? new Date(d.createdAt).toISOString() : '' }
        ];
        break;
      }

      case 'trips': {
        data = await Trip.find()
          .populate('bus', 'busNumber')
          .populate('route', 'name displayName')
          .sort({ startTime: -1 });

        headers = [
          { label: 'Trip ID', value: t => t._id.toString() },
          { label: 'Bus Number', value: t => t.bus?.busNumber || (typeof t.bus === 'string' ? t.bus : 'Unknown') },
          { label: 'Route', value: t => t.route?.displayName || t.route?.name || '—' },
          { label: 'Start Time', value: t => t.startTime ? new Date(t.startTime).toISOString() : '' },
          { label: 'End Time', value: t => t.endTime ? new Date(t.endTime).toISOString() : 'In Progress' },
          { label: 'Duration (Seconds)', value: t => t.durationSeconds || '' },
          { label: 'GPS Ping Count', value: t => t.pingCount || 0 },
          { label: 'Source', key: 'source' },
          { label: 'Outcome Status', key: 'status' }
        ];
        break;
      }

      case 'bookings': {
        data = await Booking.find()
          .populate('route', 'name displayName')
          .populate('bus', 'busNumber')
          .sort({ createdAt: -1 });

        headers = [
          { label: 'Reference Code', key: 'referenceCode' },
          { label: 'Passenger Name', key: 'passengerName' },
          { label: 'Phone Number', key: 'phoneNumber' },
          { label: 'Route', value: b => b.route?.displayName || b.route?.name || '—' },
          { label: 'Boarding Stop', key: 'boardingStop' },
          { label: 'Destination Stop', key: 'destinationStop' },
          { label: 'Distance (km)', key: 'distanceKm' },
          { label: 'Total Fare (INR)', key: 'totalFare' },
          { label: 'Seats Booked', key: 'seats' },
          { label: 'Status', key: 'status' },
          { label: 'Used / Boarded At', value: b => b.usedAt ? new Date(b.usedAt).toISOString() : 'Not Boarded' },
          { label: 'Booked At', value: b => b.createdAt ? new Date(b.createdAt).toISOString() : '' }
        ];
        break;
      }

      case 'alerts': {
        data = await Alert.find()
          .populate('route', 'name displayName')
          .sort({ createdAt: -1 });

        headers = [
          { label: 'Alert ID', value: a => a._id.toString() },
          { label: 'Title (EN)', key: 'title' },
          { label: 'Title (KN)', key: 'titleKn' },
          { label: 'Severity', key: 'severity' },
          { label: 'Category', key: 'category' },
          { label: 'Scope / Route', value: a => a.route ? (a.route.displayName || a.route.name) : 'Network-Wide' },
          { label: 'Active Status', value: a => a.active ? 'ACTIVE' : 'INACTIVE' },
          { label: 'Created At', value: a => a.createdAt ? new Date(a.createdAt).toISOString() : '' },
          { label: 'Expires At', value: a => a.expiresAt ? new Date(a.expiresAt).toISOString() : 'None' },
          { label: 'Description (EN)', key: 'description' },
          { label: 'Description (KN)', key: 'descriptionKn' }
        ];
        break;
      }

      case 'stops': {
        const routes = await Route.find().lean();
        data = [];
        for (const r of routes) {
          if (Array.isArray(r.stops)) {
            r.stops.forEach((s, idx) => {
              data.push({
                routeName: r.name,
                routeDisplayName: r.displayName || r.name,
                stopSequence: idx + 1,
                name: s.name,
                nameKannada: s.nameKannada || '',
                latitude: s.latitude,
                longitude: s.longitude,
                chainage: s.chainage !== undefined ? s.chainage : ''
              });
            });
          }
        }

        if (data.length === 0) {
          const stopDocs = await Stop.find().populate('route', 'name displayName').lean();
          data = stopDocs.map((s, idx) => ({
            routeName: s.route?.name || 'Mysuru Transit',
            routeDisplayName: s.route?.displayName || s.route?.name || 'Mysuru Transit',
            stopSequence: idx + 1,
            name: s.name,
            nameKannada: s.nameKannada || '',
            latitude: s.location?.latitude,
            longitude: s.location?.longitude,
            chainage: s.chainage !== undefined ? s.chainage : ''
          }));
        }

        headers = [
          { label: 'Route Name', key: 'routeName' },
          { label: 'Route Display Name', key: 'routeDisplayName' },
          { label: 'Stop Sequence', key: 'stopSequence' },
          { label: 'Stop Name (EN)', key: 'name' },
          { label: 'Stop Name (KN)', key: 'nameKannada' },
          { label: 'Latitude', key: 'latitude' },
          { label: 'Longitude', key: 'longitude' },
          { label: 'Chainage (m)', key: 'chainage' }
        ];
        break;
      }

      case 'all': {
        // Full operations bundle JSON
        if (format === 'json') {
          const [buses, drivers, trips, bookings, alerts, routes] = await Promise.all([
            Bus.find().populate('assignedRoute', 'name displayName').populate('assignedDriver', 'name badgeNumber').lean(),
            Driver.find().populate('assignedBus', 'busNumber').lean(),
            Trip.find().populate('bus', 'busNumber').populate('route', 'name').lean(),
            Booking.find().populate('route', 'name').lean(),
            Alert.find().populate('route', 'name').lean(),
            Route.find().lean()
          ]);

          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
          return res.status(200).send(JSON.stringify({
            exportedAt: new Date(),
            system: 'Mysuru Yatra Transit Platform',
            data: { buses, drivers, trips, bookings, alerts, routes }
          }, null, 2));
        } else {
          // If CSV requested for 'all', redirect to fleet
          return res.redirect('/api/admin/export/fleet?format=csv');
        }
      }

      default:
        return res.status(400).json({ message: `Unknown export type: ${type}. Supported: fleet, drivers, trips, bookings, alerts, stops, all` });
    }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.status(200).json({
        dataset: type,
        count: data.length,
        exportedAt: new Date(),
        data
      });
    }

    // Default: CSV format
    const csvContent = toCSV(headers, data);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csvContent);
  } catch (error) {
    console.error('Data export error:', error);
    res.status(500).json({ message: 'Export failed', error: error.message });
  }
};
