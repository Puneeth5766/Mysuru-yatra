const Route = require('../models/Route');
const Trip = require('../models/Trip');
const LocationLog = require('../models/LocationLog');
const socketService = require('./socketService');
const { haversineDistanceMeters } = require('../utils/geoCalculations');

class RouteReplayEngine {
  constructor() {
    this.isRunning = false;
    this.speedMultiplier = 1; // 1x, 2x, 5x, 10x
    this.compressHalts = true;
    this.maxHaltDurationSec = 15; // Cap long halts to 15 seconds
    this.enableReturnLeg = true;
    this.pauseAtEndSec = 10;
    this.tickIntervalId = null;

    // Runtime state
    this.route = null;
    this.pings = [];
    this.vertices = [];
    this.activeLeg = 'outbound'; // 'outbound', 'assumed-return', 'paused'
    this.currentPingIdx = 0;
    this.virtualTimeMs = 0;
    this.currentHaltDurationSec = 0;
    this.returnLegChainageMeters = 0;
    this.pauseCountdownSec = 0;
    this.currentLocation = null;
  }

  async initData() {
    const route = await Route.findOne({
      $or: [
        { name: 'Depot Route 1851 (Imported)' },
        { name: '1851' }
      ]
    });

    if (!route || !route.geometry || !route.geometry.vertices || route.geometry.vertices.length < 2) {
      throw new Error('Route 1851 geometry not found. Run route builder first.');
    }

    const trip = await Trip.findOne({ route: route._id, source: 'depot-import' });
    if (!trip) throw new Error('Depot trip not found.');

    const usablePings = await LocationLog.find({
      trip: trip._id,
      'flags.usable': true
    }).sort({ deviceTimestamp: 1, sourceRowNumber: 1 });

    if (!usablePings || usablePings.length < 2) {
      throw new Error('Insufficient usable pings for replay.');
    }

    this.route = route;
    this.vertices = route.geometry.vertices;
    this.pings = usablePings.map(p => ({
      latitude: p.latitude,
      longitude: p.longitude,
      speed: p.speed,
      heading: p.heading || 0,
      timestampMs: new Date(p.deviceTimestamp).getTime(),
      motionState: p.metrics?.motionState || 'moving'
    }));

    this.resetState();
  }

  resetState() {
    this.activeLeg = 'outbound';
    this.currentPingIdx = 0;
    this.virtualTimeMs = this.pings.length > 0 ? this.pings[0].timestampMs : 0;
    this.currentHaltDurationSec = 0;
    this.returnLegChainageMeters = this.vertices.length > 0
      ? this.vertices[this.vertices.length - 1].chainageMeters
      : 0;
    this.pauseCountdownSec = 0;

    if (this.pings.length > 0) {
      this.currentLocation = {
        latitude: this.pings[0].latitude,
        longitude: this.pings[0].longitude,
        speed: this.pings[0].speed,
        bearing: this.pings[0].heading
      };
    }
  }

  async start() {
    if (this.isRunning) return this.getStatus();
    if (!this.route || this.pings.length === 0) {
      await this.initData();
    }

    this.isRunning = true;
    console.log(`[Replay Engine] Started Route 1851 replay (${this.speedMultiplier}x, halt compression: ${this.compressHalts})`);

    this.tickIntervalId = setInterval(() => this.tick(), 1000);
    return this.getStatus();
  }

  stop() {
    if (this.tickIntervalId) {
      clearInterval(this.tickIntervalId);
      this.tickIntervalId = null;
    }
    this.isRunning = false;
    console.log('[Replay Engine] Stopped Route 1851 replay.');
    return this.getStatus();
  }

  restart() {
    this.resetState();
    console.log('[Replay Engine] Restarted Route 1851 replay to start.');
    return this.getStatus();
  }

  updateSettings(settings = {}) {
    if (settings.speedMultiplier !== undefined) {
      const mult = Number(settings.speedMultiplier);
      if ([1, 2, 5, 10].includes(mult)) this.speedMultiplier = mult;
    }
    if (settings.compressHalts !== undefined) {
      this.compressHalts = Boolean(settings.compressHalts);
    }
    if (settings.maxHaltDurationSec !== undefined) {
      this.maxHaltDurationSec = Math.max(5, Number(settings.maxHaltDurationSec));
    }
    if (settings.enableReturnLeg !== undefined) {
      this.enableReturnLeg = Boolean(settings.enableReturnLeg);
    }
    if (settings.pauseAtEndSec !== undefined) {
      this.pauseAtEndSec = Math.max(2, Number(settings.pauseAtEndSec));
    }
    return this.getStatus();
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      speedMultiplier: this.speedMultiplier,
      compressHalts: this.compressHalts,
      maxHaltDurationSec: this.maxHaltDurationSec,
      enableReturnLeg: this.enableReturnLeg,
      pauseAtEndSec: this.pauseAtEndSec,
      activeLeg: this.activeLeg,
      currentPingIndex: this.currentPingIdx,
      totalPings: this.pings.length,
      currentLocation: this.currentLocation,
      routeId: this.route ? this.route._id : null,
      tripDate: '2026-09-01'
    };
  }

  tick() {
    try {
      if (!this.isRunning || this.pings.length < 2) return;

      if (this.activeLeg === 'paused') {
        this.pauseCountdownSec -= 1;
        if (this.pauseCountdownSec <= 0) {
          this.resetState();
        }
        return;
      }

      if (this.activeLeg === 'outbound') {
        this.advanceOutbound();
      } else if (this.activeLeg === 'assumed-return') {
        this.advanceReturnLeg();
      }

      this.broadcastCurrentLocation();
    } catch (err) {
      console.error('[Replay Engine Tick Error]:', err);
    }
  }

  advanceOutbound() {
    const stepMs = 1000 * this.speedMultiplier;
    this.virtualTimeMs += stepMs;

    // Check if current ping is stationary
    const currentPing = this.pings[this.currentPingIdx];
    if (currentPing && currentPing.motionState === 'stationary' && this.compressHalts) {
      this.currentHaltDurationSec += (stepMs / 1000);
      if (this.currentHaltDurationSec >= this.maxHaltDurationSec) {
        // Fast-forward past remaining stationary pings in this cluster
        let nextMovingIdx = this.currentPingIdx;
        while (nextMovingIdx < this.pings.length && this.pings[nextMovingIdx].motionState === 'stationary') {
          nextMovingIdx++;
        }
        if (nextMovingIdx < this.pings.length) {
          this.currentPingIdx = nextMovingIdx;
          this.virtualTimeMs = this.pings[nextMovingIdx].timestampMs;
          this.currentHaltDurationSec = 0;
        }
      }
    } else {
      this.currentHaltDurationSec = 0;
    }

    // Advance currentPingIdx based on virtual timestamp
    while (
      this.currentPingIdx < this.pings.length - 1 &&
      this.virtualTimeMs >= this.pings[this.currentPingIdx + 1].timestampMs
    ) {
      this.currentPingIdx++;
    }

    // Reached end of recorded trip
    if (this.currentPingIdx >= this.pings.length - 1) {
      const lastP = this.pings[this.pings.length - 1];
      this.currentLocation = {
        latitude: lastP.latitude,
        longitude: lastP.longitude,
        speed: 0,
        bearing: lastP.heading
      };

      if (this.enableReturnLeg) {
        this.activeLeg = 'assumed-return';
        this.returnLegChainageMeters = this.vertices[this.vertices.length - 1].chainageMeters;
      } else {
        this.activeLeg = 'paused';
        this.pauseCountdownSec = this.pauseAtEndSec;
      }
      return;
    }

    // Interpolate between currentPingIdx and currentPingIdx + 1
    const pA = this.pings[this.currentPingIdx];
    const pB = this.pings[this.currentPingIdx + 1];
    const dt = pB.timestampMs - pA.timestampMs;

    let progress = dt > 0 ? (this.virtualTimeMs - pA.timestampMs) / dt : 1;
    progress = Math.max(0, Math.min(1, progress));

    const lat = pA.latitude + progress * (pB.latitude - pA.latitude);
    const lon = pA.longitude + progress * (pB.longitude - pA.longitude);
    const speed = pA.speed + progress * (pB.speed - pA.speed);

    // Compute bearing
    const toRad = d => (d * Math.PI) / 180;
    const y = Math.sin(toRad(pB.longitude - pA.longitude)) * Math.cos(toRad(pB.latitude));
    const x = Math.cos(toRad(pA.latitude)) * Math.sin(toRad(pB.latitude)) -
              Math.sin(toRad(pA.latitude)) * Math.cos(toRad(pB.latitude)) * Math.cos(toRad(pB.longitude - pA.longitude));
    let bearing = (Math.atan2(y, x) * 180) / Math.PI;
    bearing = (bearing + 360) % 360;

    this.currentLocation = {
      latitude: lat,
      longitude: lon,
      speed: Math.round(speed * 10) / 10,
      bearing: Math.round(bearing)
    };
  }

  advanceReturnLeg() {
    // Retrace line in reverse at recorded average moving speed: 28.8 km/h = 8.0 m/s
    const speedMps = 8.0;
    const stepDistanceMeters = speedMps * this.speedMultiplier;
    this.returnLegChainageMeters -= stepDistanceMeters;

    if (this.returnLegChainageMeters <= 0) {
      // Reached route origin
      this.returnLegChainageMeters = 0;
      this.activeLeg = 'paused';
      this.pauseCountdownSec = this.pauseAtEndSec;
      return;
    }

    // Find segment on route line corresponding to returnLegChainageMeters
    for (let i = this.vertices.length - 1; i > 0; i--) {
      const vPrev = this.vertices[i - 1];
      const vNext = this.vertices[i];

      if (this.returnLegChainageMeters >= vPrev.chainageMeters && this.returnLegChainageMeters <= vNext.chainageMeters) {
        const segLen = vNext.chainageMeters - vPrev.chainageMeters;
        const t = segLen > 0 ? (this.returnLegChainageMeters - vPrev.chainageMeters) / segLen : 0;

        const lat = vPrev.latitude + t * (vNext.latitude - vPrev.latitude);
        const lon = vPrev.longitude + t * (vNext.longitude - vPrev.longitude);

        // Reverse bearing from Next to Prev
        const toRad = d => (d * Math.PI) / 180;
        const y = Math.sin(toRad(vPrev.longitude - vNext.longitude)) * Math.cos(toRad(vPrev.latitude));
        const x = Math.cos(toRad(vNext.latitude)) * Math.sin(toRad(vPrev.latitude)) -
                  Math.sin(toRad(vNext.latitude)) * Math.cos(toRad(vPrev.latitude)) * Math.cos(toRad(vPrev.longitude - vNext.longitude));
        let bearing = (Math.atan2(y, x) * 180) / Math.PI;
        bearing = (bearing + 360) % 360;

        this.currentLocation = {
          latitude: lat,
          longitude: lon,
          speed: 28.8,
          bearing: Math.round(bearing)
        };
        break;
      }
    }
  }

  broadcastCurrentLocation() {
    if (!this.currentLocation || !this.route) return;

    const payload = {
      busId: 'replay-bus-1851',
      busNumber: 'REPLAY-1851',
      routeId: this.route._id.toString(),
      route: {
        _id: this.route._id,
        name: this.route.name,
        displayName: this.route.displayName
      },
      latitude: this.currentLocation.latitude,
      longitude: this.currentLocation.longitude,
      speed: this.currentLocation.speed,
      bearing: this.currentLocation.bearing,
      heading: this.currentLocation.bearing,
      timestamp: new Date(),
      source: 'replay',
      liveStatus: 'live',
      legType: this.activeLeg === 'assumed-return' ? 'assumed-return' : 'recorded',
      isAssumed: this.activeLeg === 'assumed-return',
      tripRecordedDate: '2026-09-01'
    };

    socketService.broadcastLocationUpdate(payload);
  }
}

// Singleton replay engine instance
const replayEngineInstance = new RouteReplayEngine();

module.exports = replayEngineInstance;
