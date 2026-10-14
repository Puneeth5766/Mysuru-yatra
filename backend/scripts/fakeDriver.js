#!/usr/bin/env node
/**
 * Fake Driver Phone Simulation Tool for Mysore Yatra
 * 
 * Simulates a real driver phone GPS sending live telemetry along a bus's assigned route.
 * 
 * Usage:
 *   node scripts/fakeDriver.js --bus <BUS_NUMBER> --code <DRIVER_CODE> [--speed 28] [--noise] [--gap 15]
 * 
 * Example:
 *   npm run fake-driver -- --bus KA-09-F-1001 --code K9X2-P7W9
 */

const http = require('http');

// Helper to calculate distance in km using Haversine
function getDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function calculateBearing(lat1, lon1, lat2, lon2) {
  const sLat = lat1 * (Math.PI / 180);
  const sLng = lon1 * (Math.PI / 180);
  const dLat = lat2 * (Math.PI / 180);
  const dLng = lon2 * (Math.PI / 180);

  const y = Math.sin(dLng - sLng) * Math.cos(dLat);
  const x = Math.cos(sLat) * Math.sin(dLat) -
            Math.sin(sLat) * Math.cos(dLat) * Math.cos(dLng - sLng);

  let brng = Math.atan2(y, x) * (180 / Math.PI);
  return (brng + 360) % 360;
}

// Parse command line arguments
const args = process.argv.slice(2);
function getArg(key, defaultValue = null) {
  const index = args.indexOf(key);
  if (index !== -1 && args[index + 1]) {
    return args[index + 1];
  }
  return defaultValue;
}
const hasFlag = (key) => args.includes(key);

const busNumber = getArg('--bus');
const driverCode = getArg('--code');
const speedKmh = Number(getArg('--speed', '28'));
const gapSeconds = Number(getArg('--gap', '0'));
const addNoise = hasFlag('--noise');
const apiBase = getArg('--api', 'http://localhost:5000');

if (!busNumber || !driverCode) {
  console.error('\n❌ Missing required arguments!');
  console.log('Usage: node scripts/fakeDriver.js --bus <BUS_NUMBER> --code <DRIVER_CODE> [--speed 28] [--noise] [--gap 15]\n');
  process.exit(1);
}

// HTTP Helper using fetch (Node 18+)
async function apiRequest(endpoint, method = 'GET', body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${apiBase}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `HTTP ${res.status}`);
  }
  return data;
}

let driverToken = null;
let activeTrip = null;
let isExiting = false;

// Graceful cleanup on Ctrl+C (SIGINT)
async function cleanupAndExit() {
  if (isExiting) return;
  isExiting = true;
  console.log('\n\n🛑 Stopping fake driver simulation...');

  if (driverToken && activeTrip) {
    try {
      console.log('📡 Calling End Trip to hand bus back to simulator...');
      await apiRequest('/api/driver/trip/end', 'POST', {}, driverToken);
      console.log('✅ Trip cleanly ended. Bus handed back to demo simulation.');
    } catch (err) {
      console.error('Warning during trip end:', err.message);
    }
  }
  process.exit(0);
}

process.on('SIGINT', cleanupAndExit);
process.on('SIGTERM', cleanupAndExit);

async function run() {
  console.log(`\n======================================================`);
  console.log(`🚌 Fake Driver GPS Simulator - Mysore Yatra`);
  console.log(`======================================================`);
  console.log(`Target Bus:   ${busNumber}`);
  console.log(`Driver Code:  ${driverCode}`);
  console.log(`Target Speed: ${speedKmh} km/h`);
  console.log(`GPS Noise:    ${addNoise ? 'Enabled (±3-5m)' : 'Disabled'}`);
  if (gapSeconds > 0) console.log(`Network Gap:  Simulating ${gapSeconds}s drop every ${gapSeconds * 2}s`);
  console.log(`Server API:   ${apiBase}`);
  console.log(`------------------------------------------------------\n`);

  // Step 1: Sign-in
  console.log('🔐 [1/3] Authenticating driver session...');
  let sessionData;
  try {
    sessionData = await apiRequest('/api/driver/session', 'POST', {
      busIdentifier: busNumber,
      driverCode: driverCode
    });
    driverToken = sessionData.token;
    console.log(`✅ Session opened! Token acquired for Bus ${sessionData.bus.busNumber}`);
  } catch (err) {
    console.error(`❌ Authentication failed: ${err.message}`);
    process.exit(1);
  }

  // Step 2: Start Trip
  console.log('\n🚩 [2/3] Initiating trip on assigned route...');
  try {
    const tripData = await apiRequest('/api/driver/trip/start', 'POST', {}, driverToken);
    activeTrip = tripData.trip;
    console.log(`✅ Trip active! (Trip ID: ${activeTrip.id || activeTrip._id})`);
  } catch (err) {
    if (err.message.includes('already has an active trip')) {
      console.log('ℹ️ Active trip already in progress. Resuming location streaming.');
    } else {
      console.error(`❌ Failed to start trip: ${err.message}`);
      process.exit(1);
    }
  }

  // Step 3: Fetch Route Stops
  console.log('\n🗺️ [3/3] Loading route stops...');
  const routesData = await apiRequest('/api/public/routes');
  let routeStops = [];

  const assignedRouteId = sessionData.bus.assignedRoute?._id || sessionData.bus.assignedRoute;
  const targetRoute = routesData.find(r => r._id === assignedRouteId) || routesData[0];

  if (!targetRoute || !targetRoute.stops || targetRoute.stops.length < 2) {
    console.error('❌ Could not locate route with at least 2 stops for this bus.');
    process.exit(1);
  }

  routeStops = targetRoute.stops;
  console.log(`✅ Route "${targetRoute.name}" loaded with ${routeStops.length} stops.`);
  console.log(`\n🚀 Telemetry streaming started! Press Ctrl+C anytime to end trip.\n`);

  // Telemetry loop: Move along route at speedKmh
  const intervalSeconds = 5;
  const distancePerStepKm = (speedKmh / 3600) * intervalSeconds;

  let currentStopIndex = 0;
  let currentLat = routeStops[0].latitude;
  let currentLng = routeStops[0].longitude;

  const pingBuffer = [];
  let gapCountdown = gapSeconds;
  let inGap = false;

  const intervalId = setInterval(async () => {
    if (isExiting) return;

    let targetStop = routeStops[currentStopIndex + 1];
    let distToNextKm = getDistanceKm(currentLat, currentLng, targetStop.latitude, targetStop.longitude);

    if (distToNextKm < distancePerStepKm) {
      currentStopIndex = (currentStopIndex + 1) % (routeStops.length - 1);
      targetStop = routeStops[currentStopIndex + 1];
    }

    const heading = calculateBearing(currentLat, currentLng, targetStop.latitude, targetStop.longitude);

    // Advance position along heading
    const rad = heading * (Math.PI / 180);
    const dLat = (distancePerStepKm / 6371) * (180 / Math.PI) * Math.cos(rad);
    const dLng = (distancePerStepKm / 6371) * (180 / Math.PI) * Math.sin(rad) / Math.cos(currentLat * (Math.PI / 180));

    currentLat += dLat;
    currentLng += dLng;

    // Apply optional GPS jitter
    let sendLat = currentLat;
    let sendLng = currentLng;
    if (addNoise) {
      sendLat += (Math.random() - 0.5) * 0.00006;
      sendLng += (Math.random() - 0.5) * 0.00006;
    }

    const accuracyMeters = Math.floor(Math.random() * 8) + 6; // 6m - 14m (Good)
    const currentSpeed = Math.round((speedKmh + (Math.random() * 2 - 1)) * 10) / 10;

    const ping = {
      latitude: Number(sendLat.toFixed(6)),
      longitude: Number(sendLng.toFixed(6)),
      speed: currentSpeed,
      heading: Math.round(heading),
      accuracy: accuracyMeters,
      altitude: 760,
      timestamp: Date.now()
    };

    // Simulate network gap if requested
    if (gapSeconds > 0) {
      gapCountdown -= intervalSeconds;
      if (gapCountdown <= 0) {
        inGap = !inGap;
        gapCountdown = gapSeconds;
        if (inGap) {
          console.log(`\n📶 [Network Simulation] Signal lost! Buffering offline pings...`);
        } else {
          console.log(`\n📶 [Network Simulation] Signal restored! Flushing ${pingBuffer.length + 1} queued pings...`);
        }
      }
    }

    if (inGap) {
      pingBuffer.push(ping);
      process.stdout.write(`📦 [Offline Queue: ${pingBuffer.length}] Lat: ${ping.latitude}, Lng: ${ping.longitude}\r`);
      return;
    }

    // Prepare payload (single or batch)
    let payload;
    if (pingBuffer.length > 0) {
      pingBuffer.push(ping);
      payload = { pings: [...pingBuffer] };
      pingBuffer.length = 0;
    } else {
      payload = ping;
    }

    try {
      const res = await apiRequest('/api/driver/location', 'POST', payload, driverToken);
      const isBatch = Array.isArray(payload.pings);
      console.log(
        `📡 [Ping Sent] ${isBatch ? `BATCH (${payload.pings.length} pings)` : 'LIVE'} ` +
        `Pos: (${ping.latitude}, ${ping.longitude}) | Speed: ${ping.speed} km/h | ` +
        `Heading: ${ping.heading}° | Acc: ±${ping.accuracy}m | Server: ${res.acceptedCount} accepted`
      );
    } catch (err) {
      console.error(`⚠️ Ping send error: ${err.message}. Buffering...`);
      pingBuffer.push(ping);
    }
  }, intervalSeconds * 1000);
}

run().catch((err) => {
  console.error('Fatal error in fake driver:', err);
  process.exit(1);
});
