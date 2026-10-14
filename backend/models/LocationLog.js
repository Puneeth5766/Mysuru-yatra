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
    default: 'driver-phone'
  }
}, { timestamps: false });

// Query indexes: by trip and time, and by bus and time
locationLogSchema.index({ trip: 1, deviceTimestamp: 1 });
locationLogSchema.index({ bus: 1, deviceTimestamp: -1 });

module.exports = mongoose.model('LocationLog', locationLogSchema);
