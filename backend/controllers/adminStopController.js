const Stop = require('../models/Stop');
const stopService = require('../services/stopService');

exports.createStop = async (req, res) => {
  try {
    const { routeId } = req.params;
    const adminUser = req.admin ? (req.admin.username || req.admin.id) : 'admin';
    const stop = await stopService.createStop(routeId, req.body, adminUser);
    res.status(201).json(stop);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.listStops = async (req, res) => {
  try {
    const { routeId } = req.params;
    const stops = await Stop.find({ route: routeId }).sort({ chainage: 1 });
    res.status(200).json({ count: stops.length, stops });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.updateStop = async (req, res) => {
  try {
    const stop = await stopService.updateStop(req.params.id, req.body);
    res.status(200).json(stop);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.deleteStop = async (req, res) => {
  try {
    const stop = await stopService.deleteStop(req.params.id);
    res.status(200).json({ message: 'Stop deleted successfully', stop });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.bulkImportCSV = async (req, res) => {
  try {
    const { routeId } = req.params;
    const { csvText, dryRun } = req.body;
    if (!csvText) {
      return res.status(400).json({ message: 'Missing csvText in request body' });
    }
    const isDryRun = dryRun === undefined ? true : Boolean(dryRun);
    const adminUser = req.admin ? (req.admin.username || req.admin.id) : 'admin';

    const result = await stopService.bulkImportStopsCSV(routeId, csvText, isDryRun, adminUser);
    res.status(200).json(result);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.getCandidateStops = async (req, res) => {
  try {
    const { routeId } = req.params;
    const result = await stopService.getCandidateStops(routeId);
    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
