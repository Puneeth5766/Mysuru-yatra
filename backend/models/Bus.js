const mongoose = require('mongoose');

const locationSchema = new mongoose.Schema({
  latitude: { type: Number, required: true },
  longitude: { type: Number, required: true },
  speed: { type: Number, default: 0 },
  bearing: { type: Number, default: 0 },
  heading: { type: Number, default: 0 },
  accuracy: { type: Number, default: null },
  altitude: { type: Number, default: null },
  source: { type: String, enum: ['simulated', 'live'], default: 'simulated' },
  updatedAt: { type: Date, default: Date.now }
}, { _id: false });

const busSchema = new mongoose.Schema({
  busNumber: { type: String, required: true, unique: true },
  capacity: { type: Number, default: 40, min: 1 },
  assignedRoute: { type: mongoose.Schema.Types.ObjectId, ref: 'Route' },
  assignedDriver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null },
  status: { type: String, enum: ['active', 'inactive'], default: 'inactive' },
  liveStatus: { 
    type: String, 
    enum: ['simulated', 'live', 'signal-lost'], 
    default: 'simulated' 
  },
  driverAccessCodeHash: { 
    type: String, 
    default: null, 
    select: false 
  },
  driverCodeCreatedAt: { 
    type: Date, 
    default: null 
  },
  hasDriverCode: {
    type: Boolean,
    default: false
  },
  currentLocation: {
    type: locationSchema,
    default: null
  }
}, { 
  timestamps: true,
  toJSON: {
    transform: function(doc, ret) {
      delete ret.driverAccessCodeHash;
      delete ret.driverCodeCreatedAt;
      return ret;
    }
  },
  toObject: {
    transform: function(doc, ret) {
      delete ret.driverAccessCodeHash;
      delete ret.driverCodeCreatedAt;
      return ret;
    }
  }
});

module.exports = mongoose.model('Bus', busSchema);
