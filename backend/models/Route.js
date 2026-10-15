const mongoose = require('mongoose');

const stopSchema = new mongoose.Schema({
  name: { type: String, required: true },
  nameKannada: { type: String, default: null },
  latitude: { type: Number, required: true },
  longitude: { type: Number, required: true }
});

const routeSchema = new mongoose.Schema({
  name: { type: String, required: true },
  startPoint: { type: String, required: true },
  endPoint: { type: String, required: true },
  stops: [stopSchema],
  
  // WP3 Real-Data Route Fields
  dataSource: {
    type: String,
    enum: ['real-depot', 'demo'],
    default: 'demo',
    index: true
  },
  displayName: {
    type: String,
    default: 'Route 1851 (name pending)'
  },
  directionLabel: {
    type: String,
    default: 'outbound, recorded'
  },
  provenanceNote: {
    type: String,
    default: 'Recorded GPS trip, 1 Sep 2026'
  },
  stopsPending: {
    type: Boolean,
    default: true
  },
  totalLengthMeters: {
    type: Number,
    default: 0
  },

  // Simplified Route Polyline Geometry & Chainage
  geometry: {
    type: {
      type: String,
      enum: ['LineString'],
      default: 'LineString'
    },
    coordinates: {
      type: [[Number]], // [[lon, lat], ...]
      default: []
    },
    vertices: [{
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
      chainageMeters: { type: Number, required: true }
    }],
    metadata: {
      sourceTrip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip' },
      toleranceMeters: { type: Number, default: 8 },
      pointCountBefore: { type: Number, default: 0 },
      pointCountAfter: { type: Number, default: 0 },
      totalLengthMeters: { type: Number, default: 0 },
      geometryVersion: { type: String, default: null },
      generatedAt: { type: Date, default: null }
    }
  },

  // 250m Binned Route Profile & In-Route Halts
  profile: {
    version: { type: String, default: null },
    binSizeMeters: { type: Number, default: 250 },
    tripsUsed: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Trip' }],
    dateRange: {
      start: { type: Date, default: null },
      end: { type: Date, default: null }
    },
    bins: [{
      binIndex: { type: Number, required: true },
      startChainageMeters: { type: Number, required: true },
      endChainageMeters: { type: Number, required: true },
      sampleCount: { type: Number, default: 0 },
      medianSpeedKmh: { type: Number, default: 0 },
      meanSpeedKmh: { type: Number, default: 0 },
      p10SpeedKmh: { type: Number, default: 0 },
      p90SpeedKmh: { type: Number, default: 0 },
      lowConfidence: { type: Boolean, default: true }
    }],
    halts: [{
      chainageMeters: { type: Number, required: true },
      avgDurationSeconds: { type: Number, required: true },
      sampleCount: { type: Number, default: 1 },
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true }
    }],
    generatedAt: { type: Date, default: null }
  }
}, { timestamps: true });

module.exports = mongoose.model('Route', routeSchema);
