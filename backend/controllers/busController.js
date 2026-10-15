const Bus = require('../models/Bus');
const Trip = require('../models/Trip');
const Driver = require('../models/Driver');

exports.createBus = async (req, res) => {
  try {
    const payload = { ...req.body };
    delete payload.driverAccessCodeHash;
    delete payload.driverCodeCreatedAt;

    const bus = new Bus(payload);
    await bus.save();
    const populated = await Bus.findById(bus._id).populate('assignedRoute').populate('assignedDriver');
    res.status(201).json(populated);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getBuses = async (req, res) => {
  try {
    const buses = await Bus.find().populate('assignedRoute').populate('assignedDriver');
    res.status(200).json(buses);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getBus = async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.id).populate('assignedRoute').populate('assignedDriver');
    if (!bus) return res.status(404).json({ message: 'Bus not found' });
    res.status(200).json(bus);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.updateBus = async (req, res) => {
  try {
    const updateData = { ...req.body };
    // Ensure driver code hash cannot be updated through generic CRUD
    delete updateData.driverAccessCodeHash;
    delete updateData.driverCodeCreatedAt;

    const bus = await Bus.findByIdAndUpdate(req.params.id, updateData, { new: true, runValidators: true })
      .populate('assignedRoute')
      .populate('assignedDriver');
    if (!bus) return res.status(404).json({ message: 'Bus not found' });
    res.status(200).json(bus);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.deleteBus = async (req, res) => {
  try {
    const bus = await Bus.findByIdAndDelete(req.params.id);
    if (!bus) return res.status(404).json({ message: 'Bus not found' });

    // End any active trip associated with this deleted bus
    await Trip.updateMany({ bus: req.params.id, status: 'active' }, { status: 'ended', endTime: new Date() });

    // Free any assigned driver
    await Driver.updateMany({ assignedBus: req.params.id }, { assignedBus: null, status: 'available' });

    res.status(200).json({ message: 'Bus deleted' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
