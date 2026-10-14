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
    default: 'driver-phone'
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
