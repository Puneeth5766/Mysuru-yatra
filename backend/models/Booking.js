const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  passengerName: { type: String, required: true },
  phoneNumber: { type: String, required: true },
  route: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', required: true },
  bus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus' },
  boardingStop: { type: String, required: true },
  destinationStop: { type: String, required: true },
  seats: { type: Number, required: true, min: 1 },
  referenceCode: { type: String, required: true, unique: true, index: true },
  status: { 
    type: String, 
    enum: ['booked', 'used', 'cancelled'], 
    default: 'booked',
    index: true 
  },

  // WP6: Fares by Distance
  distanceKm: { type: Number, default: 0 },
  farePerSeat: { type: Number, default: 0 },
  totalFare: { type: Number, default: 0 },

  // WP6: Mock Payment Step (clearly labelled as test)
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'cash_on_board', 'failed', 'refunded'],
    default: 'paid'
  },
  paymentMethod: { type: String, default: 'mock_test' },
  isMockPayment: { type: Boolean, default: true },
  paymentDetails: {
    transactionId: { type: String, default: null },
    simulatedAt: { type: Date, default: Date.now },
    disclaimer: {
      type: String,
      default: 'TEST SIMULATION: No real currency was transacted.'
    }
  },

  // WP6: QR Code on each ticket
  qrCodeData: { type: String, default: null },
  qrCodeDataUrl: { type: String, default: null },

  // WP6: Ticket Validation State & History
  usedAt: { type: Date, default: null },
  validatedBy: { type: String, default: null }, // Conductor ID, Admin, or 'Conductor Scanner'
  validationHistory: [{
    action: { type: String, enum: ['validated', 'rejected_reused', 'rejected_cancelled', 'manual_override'] },
    timestamp: { type: Date, default: Date.now },
    validator: { type: String, default: 'Conductor' },
    note: { type: String, default: '' }
  }]
}, { timestamps: true });

module.exports = mongoose.model('Booking', bookingSchema);
