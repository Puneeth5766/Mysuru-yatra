const mongoose = require('mongoose');

const stopSchema = new mongoose.Schema({
  route: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Route',
    required: true,
    index: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  nameKannada: {
    type: String,
    default: null,
    trim: true
  },
  location: {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true }
  },
  // Snapped distance from route line in meters (for audit trail)
  snapDistanceMeters: {
    type: Number,
    default: 0
  },
  // Along-route distance in meters from start of route polyline
  chainage: {
    type: Number,
    required: true,
    index: true
  },
  type: {
    type: String,
    enum: ['regular', 'terminus'],
    default: 'regular'
  },
  confirmed: {
    type: Boolean,
    default: false,
    index: true
  },
  createdBy: {
    type: String,
    default: 'admin'
  },
  source: {
    type: String,
    enum: ['manual', 'csv-import'],
    default: 'manual'
  }
}, { timestamps: true });

// Ensure names are unique per route
stopSchema.index({ route: 1, name: 1 }, { unique: true });

// Primary sorting index: order is ALWAYS derived from chainage
stopSchema.index({ route: 1, chainage: 1 });

module.exports = mongoose.model('Stop', stopSchema);
