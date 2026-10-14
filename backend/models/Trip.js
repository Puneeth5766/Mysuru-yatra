const mongoose = require('mongoose');

const tripSchema = new mongoose.Schema({
  bus: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Bus',
    required: true,
    index: true
  },
  route: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Route',
    required: true,
    index: true
  },
  startTime: {
    type: Date,
    default: Date.now,
    required: true
  },
  endTime: {
    type: Date,
    default: null
  },
  status: {
    type: String,
    enum: ['active', 'ended', 'auto-ended'],
    default: 'active',
    index: true
  },
  source: {
    type: String,
    enum: ['driver-phone', 'depot-import', 'simulated'],
    default: 'driver-phone',
    index: true
  },
  // Depot imported trip reference fields (traceability to depot schedule)
  depotScheduleId: {
    type: String,
    default: null
  },
  depotTripNo: {
    type: String,
    default: null
  },
  depotScheduleDate: {
    type: String,
    default: null
  },
  rawDepotTripDetails: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  // Cleaning pipeline output metadata & research audit trail
  cleaningVersion: {
    type: String,
    default: null
  },
  cleanedAt: {
    type: Date,
    default: null
  },
  halts: [{
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    durationSeconds: { type: Number, required: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    isTerminusLayover: { type: Boolean, default: false },
    layoverType: { 
      type: String, 
      enum: ['start-layover', 'in-route', 'terminus-layover'],
      default: 'in-route'
    }
  }],
  summary: {
    totalDistanceKm: { type: Number, default: 0 },
    totalDurationSeconds: { type: Number, default: 0 },
    movingTimeSeconds: { type: Number, default: 0 },
    haltTimeSeconds: { type: Number, default: 0 },
    inRouteHaltTimeSeconds: { type: Number, default: 0 },
    terminusLayoverTimeSeconds: { type: Number, default: 0 },
    avgSpeedKmh: { type: Number, default: 0 },
    avgMovingSpeedKmh: { type: Number, default: 0 },
    percentiles: {
      p10: { type: Number, default: 0 },
      p50: { type: Number, default: 0 },
      p90: { type: Number, default: 0 }
    },
    qualityCounts: {
      duplicateTimestamps: { type: Number, default: 0 },
      outOfOrder: { type: Number, default: 0 },
      lowAccuracy: { type: Number, default: 0 },
      impossibleJumps: { type: Number, default: 0 },
      usablePings: { type: Number, default: 0 },
      totalPings: { type: Number, default: 0 }
    },
    dataQualityScore: { type: Number, default: 100 }
  },
  lastPingTime: {
    type: Date,
    default: Date.now
  },
  pingCount: {
    type: Number,
    default: 0
  },
  lastLocation: {
    latitude: { type: Number },
    longitude: { type: Number },
    speed: { type: Number, default: 0 },
    heading: { type: Number, default: 0 },
    accuracy: { type: Number },
    altitude: { type: Number },
    timestamp: { type: Date }
  }
}, { timestamps: true });

// Compound index for querying active trips by bus
tripSchema.index({ bus: 1, status: 1 });

module.exports = mongoose.model('Trip', tripSchema);
