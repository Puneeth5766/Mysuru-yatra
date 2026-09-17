const mongoose = require('mongoose');

const locationSchema = new mongoose.Schema({
  latitude: { type: Number, required: true },
  longitude: { type: Number, required: true },
  updatedAt: { type: Date, default: Date.now }
});

const busSchema = new mongoose.Schema({
  busNumber: { type: String, required: true, unique: true },
  assignedRoute: { type: mongoose.Schema.Types.ObjectId, ref: 'Route' },
  status: { type: String, enum: ['active', 'inactive'], default: 'inactive' },
  currentLocation: {
    type: locationSchema,
    default: null
  }
}, { timestamps: true });

module.exports = mongoose.model('Bus', busSchema);
