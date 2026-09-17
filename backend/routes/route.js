const express = require('express');
const router = express.Router();
const routeController = require('../controllers/routeController');
const auth = require('../middleware/authMiddleware');

router.use(auth); // Protect all route endpoints

router.post('/', routeController.createRoute);
router.get('/', routeController.getRoutes);
router.get('/:id', routeController.getRoute);
router.put('/:id', routeController.updateRoute);
router.delete('/:id', routeController.deleteRoute);

module.exports = router;
