const express = require('express');
const router = express.Router();
const busController = require('../controllers/busController');
const driverCodeController = require('../controllers/driverCodeController');
const auth = require('../middleware/authMiddleware');

router.use(auth); // Protect all bus endpoints with Admin JWT

// Bus CRUD operations
router.post('/', busController.createBus);
router.get('/', busController.getBuses);
router.get('/:id', busController.getBus);
router.put('/:id', busController.updateBus);
router.delete('/:id', busController.deleteBus);

// Driver Access Code management (Admin only)
router.post('/:id/driver-code', driverCodeController.generateDriverCode);
router.delete('/:id/driver-code', driverCodeController.revokeDriverCode);

module.exports = router;
