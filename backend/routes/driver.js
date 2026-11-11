const express = require('express');
const router = express.Router();

const driverSessionController = require('../controllers/driverSessionController');
const tripController = require('../controllers/tripController');
const locationController = require('../controllers/locationController');

const driverAuth = require('../middleware/driverAuthMiddleware');
const { checkDriverLoginLockout, limitLocationPingRate } = require('../middleware/rateLimiter');
const { validateDriverLogin } = require('../middleware/validationMiddleware');

// 1. Driver Session Authentication (Public with lockout rate limiter)
router.post('/session', checkDriverLoginLockout, validateDriverLogin, driverSessionController.createSession);

// 2. Trip Lifecycle Endpoints (Protected by Driver JWT)
router.post('/trip/start', driverAuth, tripController.startTrip);
router.post('/trip/end', driverAuth, tripController.endTrip);
router.get('/trip/current', driverAuth, tripController.getCurrentTrip);

// 3. Location Ingestion Endpoint (Protected by Driver JWT and 2-second average rate limiter)
router.post('/location', driverAuth, limitLocationPingRate, locationController.ingestLocation);

// 4. Lightweight Driver Client Status Endpoint (Protected by Driver JWT)
router.post('/status', driverAuth, locationController.reportDriverStatus);

module.exports = router;
