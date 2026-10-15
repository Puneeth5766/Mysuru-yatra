const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const tripController = require('../controllers/tripController');
const adminStopController = require('../controllers/adminStopController');
const routeProfileService = require('../services/routeProfileService');
const replayEngine = require('../services/routeReplayService');
const auth = require('../middleware/authMiddleware');
const alertController = require('../controllers/alertController');
const driverController = require('../controllers/driverController');
const exportController = require('../controllers/exportController');
const { validateAdminAuth } = require('../middleware/validationMiddleware');

router.post('/signup', validateAdminAuth, adminController.signup);
router.post('/login', validateAdminAuth, adminController.login);

// Telemetry & trip reporting for research (Admin only)
router.get('/trips', auth, tripController.getAdminTrips);

// WP3: Stop Management & Candidate Suggestions (Admin only)
router.post('/routes/:routeId/stops', auth, adminStopController.createStop);
router.get('/routes/:routeId/stops', auth, adminStopController.listStops);
router.put('/stops/:id', auth, adminStopController.updateStop);
router.delete('/stops/:id', auth, adminStopController.deleteStop);
router.post('/routes/:routeId/stops/bulk-csv', auth, adminStopController.bulkImportCSV);
router.get('/routes/:routeId/candidate-stops', auth, adminStopController.getCandidateStops);

// WP3: Route Profile Rebuild (Admin only)
router.post('/routes/:routeId/profile/rebuild', auth, async (req, res) => {
  try {
    const result = await routeProfileService.buildRouteProfile(req.params.routeId);
    res.status(200).json({ message: 'Route profile rebuilt successfully', ...result });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// WP3: Replay Engine Controls (Admin only)
router.post('/replay/start', auth, async (req, res) => {
  try {
    const status = await replayEngine.start();
    res.status(200).json({ message: 'Replay started', status });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

router.post('/replay/stop', auth, (req, res) => {
  const status = replayEngine.stop();
  res.status(200).json({ message: 'Replay stopped', status });
});

router.post('/replay/restart', auth, (req, res) => {
  const status = replayEngine.restart();
  res.status(200).json({ message: 'Replay restarted', status });
});

router.get('/replay/status', auth, (req, res) => {
  res.status(200).json(replayEngine.getStatus());
});

router.put('/replay/settings', auth, (req, res) => {
  const status = replayEngine.updateSettings(req.body);
  res.status(200).json({ message: 'Replay settings updated', status });
});

// WP7: Service Alert Administration (Admin only)
router.get('/alerts', auth, alertController.getAdminAlerts);
router.post('/alerts', auth, alertController.createAlert);
router.put('/alerts/:id', auth, alertController.updateAlert);
router.delete('/alerts/:id', auth, alertController.deleteAlert);

// WP8: Driver Profile & Bus-to-Driver Assignment (Admin only)
router.get('/drivers', auth, driverController.getDrivers);
router.post('/drivers', auth, driverController.createDriver);
router.get('/drivers/:id', auth, driverController.getDriver);
router.put('/drivers/:id', auth, driverController.updateDriver);
router.delete('/drivers/:id', auth, driverController.deleteDriver);
router.post('/drivers/assign', auth, driverController.assignDriverToBus);
router.post('/drivers/unassign', auth, driverController.unassignDriver);

// WP8: Operations Data Export Engine (Admin only)
router.get('/export', auth, exportController.getExportSummary);
router.get('/export/:type', auth, exportController.exportData);

module.exports = router;
