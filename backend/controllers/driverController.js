const Driver = require('../models/Driver');
const Bus = require('../models/Bus');
const Route = require('../models/Route');

/**
 * List all drivers with optional filtering by status, shift, or search query.
 */
exports.getDrivers = async (req, res) => {
  try {
    const { status, shift, search } = req.query;
    const query = {};

    if (status) query.status = status;
    if (shift) query.shift = shift;
    if (search) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [
        { name: regex },
        { nameKannada: regex },
        { badgeNumber: regex },
        { phone: regex },
        { licenseNumber: regex }
      ];
    }

    const drivers = await Driver.find(query)
      .populate('assignedBus', 'busNumber capacity status liveStatus')
      .populate('assignedRoute', 'name displayName')
      .sort({ createdAt: -1 });

    res.status(200).json(drivers);
  } catch (error) {
    console.error('Error fetching drivers:', error);
    res.status(500).json({ message: 'Failed to fetch drivers', error: error.message });
  }
};

/**
 * Get a single driver by ID.
 */
exports.getDriver = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id)
      .populate('assignedBus')
      .populate('assignedRoute');

    if (!driver) {
      return res.status(404).json({ message: 'Driver not found' });
    }

    res.status(200).json(driver);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch driver', error: error.message });
  }
};

/**
 * Create a new driver record.
 */
exports.createDriver = async (req, res) => {
  try {
    const {
      name,
      nameKannada,
      badgeNumber,
      phone,
      licenseNumber,
      shift,
      status,
      experienceYears,
      emergencyContact,
      notes
    } = req.body;

    if (!name || !badgeNumber || !phone) {
      return res.status(400).json({ message: 'Name, Badge Number, and Phone are required.' });
    }

    const existing = await Driver.findOne({ badgeNumber: badgeNumber.trim().toUpperCase() });
    if (existing) {
      return res.status(400).json({ message: `Driver with badge ${badgeNumber.toUpperCase()} already exists.` });
    }

    const driver = new Driver({
      name: name.trim(),
      nameKannada: (nameKannada || '').trim(),
      badgeNumber: badgeNumber.trim().toUpperCase(),
      phone: phone.trim(),
      licenseNumber: (licenseNumber || '').trim(),
      shift: shift || 'general',
      status: status || 'available',
      experienceYears: Number(experienceYears) || 0,
      emergencyContact: (emergencyContact || '').trim(),
      notes: (notes || '').trim()
    });

    await driver.save();
    res.status(201).json(driver);
  } catch (error) {
    console.error('Error creating driver:', error);
    res.status(400).json({ message: 'Failed to create driver', error: error.message });
  }
};

/**
 * Update an existing driver.
 */
exports.updateDriver = async (req, res) => {
  try {
    const updates = { ...req.body };
    delete updates.assignedBus; // Use explicit assignment endpoint for bus pairing

    if (updates.badgeNumber) {
      updates.badgeNumber = updates.badgeNumber.trim().toUpperCase();
      const existing = await Driver.findOne({
        badgeNumber: updates.badgeNumber,
        _id: { $ne: req.params.id }
      });
      if (existing) {
        return res.status(400).json({ message: `Badge ${updates.badgeNumber} is already in use by another driver.` });
      }
    }

    const driver = await Driver.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    })
      .populate('assignedBus')
      .populate('assignedRoute');

    if (!driver) {
      return res.status(404).json({ message: 'Driver not found' });
    }

    res.status(200).json(driver);
  } catch (error) {
    res.status(400).json({ message: 'Failed to update driver', error: error.message });
  }
};

/**
 * Delete a driver and decouple from any assigned bus.
 */
exports.deleteDriver = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) {
      return res.status(404).json({ message: 'Driver not found' });
    }

    if (driver.assignedBus) {
      await Bus.findByIdAndUpdate(driver.assignedBus, { assignedDriver: null });
    }

    await Driver.findByIdAndDelete(req.params.id);
    res.status(200).json({ message: 'Driver deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete driver', error: error.message });
  }
};

/**
 * Pair/assign a driver to a specific bus.
 * Atomically re-binds any prior bus or driver assignments.
 */
exports.assignDriverToBus = async (req, res) => {
  try {
    const { driverId, busId } = req.body;

    if (!driverId || !busId) {
      return res.status(400).json({ message: 'Both driverId and busId are required for assignment.' });
    }

    const driver = await Driver.findById(driverId);
    if (!driver) {
      return res.status(404).json({ message: 'Driver not found' });
    }

    const bus = await Bus.findById(busId);
    if (!bus) {
      return res.status(404).json({ message: 'Bus not found' });
    }

    // 1. If bus already had a different driver, unbind that driver
    if (bus.assignedDriver && bus.assignedDriver.toString() !== driverId) {
      await Driver.findByIdAndUpdate(bus.assignedDriver, {
        assignedBus: null,
        assignedRoute: null,
        status: 'available'
      });
    }

    // 2. If driver was already assigned to another bus, unbind that other bus
    if (driver.assignedBus && driver.assignedBus.toString() !== busId) {
      await Bus.findByIdAndUpdate(driver.assignedBus, {
        assignedDriver: null
      });
    }

    // 3. Atomically bind bus and driver
    bus.assignedDriver = driver._id;
    await bus.save();

    driver.assignedBus = bus._id;
    driver.assignedRoute = bus.assignedRoute || null;
    driver.status = 'assigned';
    await driver.save();

    const populatedDriver = await Driver.findById(driver._id)
      .populate('assignedBus', 'busNumber capacity status liveStatus')
      .populate('assignedRoute', 'name displayName');

    const populatedBus = await Bus.findById(bus._id)
      .populate('assignedRoute')
      .populate('assignedDriver');

    res.status(200).json({
      message: `Driver ${driver.name} successfully assigned to Bus ${bus.busNumber}`,
      driver: populatedDriver,
      bus: populatedBus
    });
  } catch (error) {
    console.error('Error assigning driver to bus:', error);
    res.status(500).json({ message: 'Failed to assign driver', error: error.message });
  }
};

/**
 * Unassign a driver from a bus.
 */
exports.unassignDriver = async (req, res) => {
  try {
    const { driverId, busId } = req.body;

    if (!driverId && !busId) {
      return res.status(400).json({ message: 'Either driverId or busId is required to unassign.' });
    }

    let targetDriver = null;
    let targetBus = null;

    if (driverId) {
      targetDriver = await Driver.findById(driverId);
      if (targetDriver && targetDriver.assignedBus) {
        targetBus = await Bus.findById(targetDriver.assignedBus);
      }
    } else if (busId) {
      targetBus = await Bus.findById(busId);
      if (targetBus && targetBus.assignedDriver) {
        targetDriver = await Driver.findById(targetBus.assignedDriver);
      }
    }

    if (targetDriver) {
      targetDriver.assignedBus = null;
      targetDriver.assignedRoute = null;
      targetDriver.status = 'available';
      await targetDriver.save();
    }

    if (targetBus) {
      targetBus.assignedDriver = null;
      await targetBus.save();
    }

    res.status(200).json({
      message: 'Driver and bus successfully unassigned',
      driverId: targetDriver?._id,
      busId: targetBus?._id
    });
  } catch (error) {
    console.error('Error unassigning driver:', error);
    res.status(500).json({ message: 'Failed to unassign driver', error: error.message });
  }
};
