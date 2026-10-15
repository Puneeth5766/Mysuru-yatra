const express = require('express');
const router = express.Router();
const mlController = require('../controllers/mlController');
const auth = require('../middleware/authMiddleware');

// Public or Admin ML Status & Health
router.get('/status', mlController.getStatus);

// Operations & Governance (Protected or available for testing)
router.post('/export-csv', auth, mlController.exportCSV);
router.post('/train', auth, mlController.trainModel);
router.post('/evaluate', auth, mlController.evaluateModel);
router.post('/compare', mlController.predictCompare);
router.post('/toggle-switch', auth, mlController.toggleSwitch);

module.exports = router;
