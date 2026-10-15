const mongoose = require('mongoose');

const driverSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  nameKannada: {
    type: String,
    trim: true,
    default: ''
  },
  badgeNumber: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    uppercase: true
  },
  phone: {
    type: String,
    required: true,
    trim: true
  },
  licenseNumber: {
    type: String,
    trim: true,
    default: ''
  },
  shift: {
    type: String,
    enum: ['morning', 'evening', 'night', 'general'],
    default: 'general'
  },
  status: {
    type: String,
    enum: ['available', 'assigned', 'on-duty', 'off-duty'],
    default: 'available'
  },
  assignedBus: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Bus',
    default: null
  },
  assignedRoute: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Route',
    default: null
  },
  experienceYears: {
    type: Number,
    default: 5,
    min: 0
  },
  emergencyContact: {
    type: String,
    trim: true,
    default: ''
  },
  notes: {
    type: String,
    trim: true,
    default: ''
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Driver', driverSchema);
