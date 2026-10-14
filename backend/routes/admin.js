const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const tripController = require('../controllers/tripController');
const auth = require('../middleware/authMiddleware');

router.post('/signup', adminController.signup);
router.post('/login', adminController.login);

// Telemetry & trip reporting for research (Admin only)
router.get('/trips', auth, tripController.getAdminTrips);

module.exports = router;
