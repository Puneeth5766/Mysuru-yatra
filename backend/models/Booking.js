const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  passengerName: { type: String, required: true },
  phoneNumber: { type: String, required: true },
  route: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', required: true },
  bus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus' }, // Optional, maybe assigned automatically
  boardingStop: { type: String, required: true },
  destinationStop: { type: String, required: true },
  seats: { type: Number, required: true, min: 1 },
  referenceCode: { type: String, required: true, unique: true },
  status: { type: String, enum: ['booked', 'cancelled'], default: 'booked' }
}, { timestamps: true });

module.exports = mongoose.model('Booking', bookingSchema);
