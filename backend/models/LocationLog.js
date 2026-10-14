const mongoose = require('mongoose');

const locationLogSchema = new mongoose.Schema({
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
  trip: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Trip',
    required: true,
    index: true
  },
  latitude: {
    type: Number,
    required: true
  },
  longitude: {
    type: Number,
    required: true
  },
  speed: {
    type: Number,
    default: 0 // in km/h
  },
  heading: {
    type: Number,
    default: 0 // 0-360 degrees
  },
  accuracy: {
    type: Number,
    default: null // in meters
  },
  altitude: {
    type: Number,
    default: null // in meters
  },
  deviceTimestamp: {
    type: Date,
    required: true,
    index: true
  },
  serverReceiveTime: {
    type: Date,
    default: Date.now,
    required: true
  },
  source: {
    type: String,
    enum: ['driver-phone', 'depot-import', 'simulated'],
    default: 'driver-phone',
    index: true
  },
  // Traceability for depot imports (original raw identifiers and row index)
  rawDepotData: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  sourceRowNumber: {
    type: Number,
    default: null
  },
  // Cleaning pipeline metadata and quality flags (immutable raw data remains untouched)
  cleaningVersion: {
    type: String,
    default: null
  },
  cleanedAt: {
    type: Date,
    default: null
  },
  flags: {
    duplicateTimestamp: { type: Boolean, default: false },
    outOfOrder: { type: Boolean, default: false },
    lowAccuracy: { type: Boolean, default: false },
    impossibleJump: { type: Boolean, default: false },
    usable: { type: Boolean, default: true }
  },
  // Derived research metrics computed by deterministic cleaning pipeline
  metrics: {
    distanceFromPrevMeters: { type: Number, default: 0 },
    impliedSpeedKmh: { type: Number, default: 0 },
    cumulativeDistanceKm: { type: Number, default: 0 },
    elapsedSeconds: { type: Number, default: 0 },
    motionState: { type: String, enum: ['moving', 'stationary', 'unknown'], default: 'unknown' }
  }
}, { timestamps: false });

// Query indexes: by trip and time, and by bus and time
locationLogSchema.index({ trip: 1, deviceTimestamp: 1 });
locationLogSchema.index({ bus: 1, deviceTimestamp: -1 });

// Unique constraint: prevents the exact same ping being stored twice for the same trip and timestamp
locationLogSchema.index({ trip: 1, deviceTimestamp: 1, sourceRowNumber: 1 }, { unique: true });

module.exports = mongoose.model('LocationLog', locationLogSchema);
