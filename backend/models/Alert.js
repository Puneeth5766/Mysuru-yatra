const mongoose = require('mongoose');

const alertSchema = new mongoose.Schema({
  // Driver Monitoring Alert Fields
  type: {
    type: String,
    enum: ['TRIP_NOT_STARTED', 'SIGNAL_LOST', 'GPS_OFF_EARLY', 'PERMISSION_DENIED', 'SERVICE_ALERT'],
    index: true
  },
  bus: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Bus',
    default: null,
    index: true
  },
  route: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Route',
    default: null,
    index: true
  },
  shift: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Shift',
    default: null,
    index: true
  },
  driverCodeRef: {
    type: String,
    default: null
  },
  message: {
    type: String,
    trim: true,
    default: ''
  },
  severity: {
    type: String,
    enum: ['info', 'warning', 'critical'],
    default: 'warning',
    index: true
  },
  status: {
    type: String,
    enum: ['open', 'acknowledged', 'resolved'],
    default: 'open',
    index: true
  },
  acknowledgedAt: {
    type: Date,
    default: null
  },
  acknowledgedBy: {
    type: String,
    default: null
  },
  resolvedAt: {
    type: Date,
    default: null
  },
  resolvedReason: {
    type: String,
    enum: ['manual', 'auto', null],
    default: null
  },
  dedupKey: {
    type: String,
    sparse: true,
    index: true
  },

  // Legacy WP7 Service Alert Fields (Preserved for Passenger Advisories)
  title: {
    type: String,
    trim: true,
    default: ''
  },
  titleKn: {
    type: String,
    trim: true,
    default: ''
  },
  description: {
    type: String,
    trim: true,
    default: ''
  },
  descriptionKn: {
    type: String,
    trim: true,
    default: ''
  },
  category: {
    type: String,
    enum: ['delay', 'diversion', 'weather', 'festival_special', 'maintenance', 'general'],
    default: 'general'
  },
  active: {
    type: Boolean,
    default: true,
    index: true
  },
  createdBy: {
    type: String,
    default: 'admin'
  },
  expiresAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

// Compound indexes for alert queries
alertSchema.index({ status: 1, type: 1, createdAt: -1 });
alertSchema.index({ bus: 1, status: 1 });
alertSchema.index({ dedupKey: 1, status: 1 });

module.exports = mongoose.model('Alert', alertSchema);
