const Booking = require('../models/Booking');

// Utility to generate a unique 6-character alphanumeric reference code
const generateRefCode = () => {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
};

// --- PUBLIC ENDPOINTS ---

exports.createBooking = async (req, res) => {
  try {
    const { passengerName, phoneNumber, route, boardingStop, destinationStop, seats } = req.body;

    const referenceCode = generateRefCode();
    
    const booking = new Booking({
      passengerName,
      phoneNumber,
      route,
      boardingStop,
      destinationStop,
      seats,
      referenceCode
    });

    await booking.save();
    res.status(201).json({ message: 'Booking successful', referenceCode });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getBooking = async (req, res) => {
  try {
    const { referenceCode, phoneNumber } = req.query;
    if (!referenceCode || !phoneNumber) {
      return res.status(400).json({ message: 'Reference code and phone number are required.' });
    }

    const booking = await Booking.findOne({ referenceCode, phoneNumber }).populate('route', 'name');
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found. Check details.' });
    }

    res.status(200).json(booking);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.cancelBookingPublic = async (req, res) => {
  try {
    const { referenceCode, phoneNumber } = req.body;
    
    const booking = await Booking.findOne({ referenceCode, phoneNumber });
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found.' });
    }

    if (booking.status === 'cancelled') {
      return res.status(400).json({ message: 'Booking is already cancelled.' });
    }

    booking.status = 'cancelled';
    await booking.save();
    
    res.status(200).json({ message: 'Booking cancelled successfully.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// --- ADMIN ENDPOINTS ---

exports.getAllBookings = async (req, res) => {
  try {
    const filter = {};
    if (req.query.route) filter.route = req.query.route;
    if (req.query.status) filter.status = req.query.status;

    const bookings = await Booking.find(filter)
      .populate('route', 'name')
      .sort({ createdAt: -1 });

    res.status(200).json(bookings);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getBookingStats = async (req, res) => {
  try {
    const totalBookings = await Booking.countDocuments();
    const activeBookings = await Booking.countDocuments({ status: 'booked' });
    const cancelledBookings = await Booking.countDocuments({ status: 'cancelled' });
    
    // Aggregate passenger counts for active bookings
    const activeAgg = await Booking.aggregate([
      { $match: { status: 'booked' } },
      { $group: { _id: null, totalPassengers: { $sum: '$seats' } } }
    ]);
    const totalPassengers = activeAgg.length > 0 ? activeAgg[0].totalPassengers : 0;

    // Aggregate by Route
    const routeBreakdown = await Booking.aggregate([
      { $match: { status: 'booked' } },
      { $group: { _id: '$route', count: { $sum: 1 }, passengers: { $sum: '$seats' } } },
      {
        $lookup: {
          from: 'routes',
          localField: '_id',
          foreignField: '_id',
          as: 'routeDetails'
        }
      },
      { $unwind: '$routeDetails' },
      { $project: { routeName: '$routeDetails.name', count: 1, passengers: 1, _id: 0 } }
    ]);

    res.status(200).json({
      totalBookings,
      activeBookings,
      cancelledBookings,
      totalPassengers,
      routeBreakdown
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.cancelBookingAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findByIdAndUpdate(id, { status: 'cancelled' }, { new: true });
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    res.status(200).json({ message: 'Booking cancelled.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
