const Bus = require('../models/Bus');
const Trip = require('../models/Trip');

exports.createBus = async (req, res) => {
  try {
    const payload = { ...req.body };
    delete payload.driverAccessCodeHash;
    delete payload.driverCodeCreatedAt;

    const bus = new Bus(payload);
    await bus.save();
    res.status(201).json(bus);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getBuses = async (req, res) => {
  try {
    const buses = await Bus.find().populate('assignedRoute');
    res.status(200).json(buses);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getBus = async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.id).populate('assignedRoute');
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

    const bus = await Bus.findByIdAndUpdate(req.params.id, updateData, { new: true, runValidators: true }).populate('assignedRoute');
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

    res.status(200).json({ message: 'Bus deleted' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
