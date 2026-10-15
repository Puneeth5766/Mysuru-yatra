const express = require('express');
const router = express.Router();
const bookingController = require('../controllers/bookingController');
const auth = require('../middleware/authMiddleware');
const { limitPublicBookingRate, limitPublicLookupRate } = require('../middleware/rateLimiter');
const {
  validateBookingCreate,
  validateBookingLookup,
  validateFareQuote
} = require('../middleware/validationMiddleware');

// Public Sub-routes
const publicRouter = express.Router();
publicRouter.post('/', limitPublicBookingRate, validateBookingCreate, bookingController.createBooking);
publicRouter.get('/lookup', limitPublicLookupRate, validateBookingLookup, bookingController.getBooking);
publicRouter.post('/cancel', limitPublicLookupRate, bookingController.cancelBookingPublic);
publicRouter.get('/fare-quote', limitPublicLookupRate, validateFareQuote, bookingController.getFareQuote);
publicRouter.get('/seat-availability', limitPublicLookupRate, bookingController.getSeatAvailabilityEndpoint);
publicRouter.post('/validate', bookingController.validateTicket); // Accessible on bus scanner
router.use('/public', publicRouter);

// General Conductor / Scanner endpoint
router.post('/validate', bookingController.validateTicket);

// Admin Sub-routes
const adminRouter = express.Router();
adminRouter.use(auth); // Protect admin endpoints
adminRouter.get('/', bookingController.getAllBookings);
adminRouter.get('/stats', bookingController.getBookingStats);
adminRouter.put('/:id/cancel', bookingController.cancelBookingAdmin);
adminRouter.post('/validate', bookingController.validateTicket);
router.use('/admin', adminRouter);

module.exports = router;
