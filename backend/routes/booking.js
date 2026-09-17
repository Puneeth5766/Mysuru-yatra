const express = require('express');
const router = express.Router();
const bookingController = require('../controllers/bookingController');
const auth = require('../middleware/authMiddleware');

// Public Sub-routes
const publicRouter = express.Router();
publicRouter.post('/', bookingController.createBooking);
publicRouter.get('/lookup', bookingController.getBooking);
publicRouter.post('/cancel', bookingController.cancelBookingPublic);
router.use('/public', publicRouter);

// Admin Sub-routes
const adminRouter = express.Router();
adminRouter.use(auth); // Protect admin endpoints
adminRouter.get('/', bookingController.getAllBookings);
adminRouter.get('/stats', bookingController.getBookingStats);
adminRouter.put('/:id/cancel', bookingController.cancelBookingAdmin);
router.use('/admin', adminRouter);

module.exports = router;
