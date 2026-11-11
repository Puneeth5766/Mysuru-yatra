const mongoose = require('mongoose');

const shiftSchema = new mongoose.Schema({
  bus: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Bus',
    required: true,
    index: true
  },
  route: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Route',
    default: null,
    index: true
  },
  name: {
    type: String,
    trim: true,
    default: ''
  },
  daysOfWeek: [{
    type: Number,
    min: 0,
    max: 6,
    required: true
  }],
  startTime: {
    type: String,
    required: true,
    trim: true,
    match: [/^([01]\d|2[0-3]):([0-5]\d)$/, 'Please provide a valid 24h start time in HH:mm format']
  },
  endTime: {
    type: String,
    required: true,
    trim: true,
    match: [/^([01]\d|2[0-3]):([0-5]\d)$/, 'Please provide a valid 24h end time in HH:mm format']
  },
  timezone: {
    type: String,
    default: 'Asia/Kolkata'
  },
  active: {
    type: Boolean,
    default: true,
    index: true
  }
}, {
  timestamps: true
});

// Index for looking up active shifts for a specific bus
shiftSchema.index({ bus: 1, active: 1 });

module.exports = mongoose.model('Shift', shiftSchema);
