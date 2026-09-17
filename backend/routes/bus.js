const express = require('express');
const router = express.Router();
const busController = require('../controllers/busController');
const auth = require('../middleware/authMiddleware');

router.use(auth); // Protect all bus endpoints

router.post('/', busController.createBus);
router.get('/', busController.getBuses);
router.get('/:id', busController.getBus);
router.put('/:id', busController.updateBus);
router.delete('/:id', busController.deleteBus);

module.exports = router;
