const Shift = require('../models/Shift');
const Bus = require('../models/Bus');
const { validateShiftInput, checkShiftOverlap } = require('../utils/shiftValidator');

/**
 * Admin: Create a new shift schedule for a bus.
 * Validates 24h times, end > start, valid days of week, and prevents overlapping shifts.
 */
exports.createShift = async (req, res) => {
  try {
    const busId = req.params.busId || req.body.busId || req.body.bus;
    const { name, startTime, endTime, daysOfWeek, route, active, timezone } = req.body;

    const validation = validateShiftInput({
      bus: busId,
      startTime,
      endTime,
      daysOfWeek
    });

    if (!validation.isValid) {
      return res.status(400).json({
        message: 'Invalid shift parameters',
        errors: validation.errors
      });
    }

    // Verify target bus exists
    const bus = await Bus.findById(busId);
    if (!bus) {
      return res.status(404).json({ message: `Bus with ID ${busId} not found.` });
    }

    // Check for overlap against existing active shifts for this bus
    const existingShifts = await Shift.find({ bus: busId, active: true });
    const overlapResult = checkShiftOverlap(
      {
        startTime: validation.sanitized.startTime,
        endTime: validation.sanitized.endTime,
        daysOfWeek: validation.sanitized.daysOfWeek,
        active: active !== undefined ? Boolean(active) : true
      },
      existingShifts
    );

    if (overlapResult.hasOverlap) {
      return res.status(409).json({
        message: 'Shift time overlaps with an existing active shift for this bus.',
        conflictingShift: {
          id: overlapResult.conflictingShift._id,
          name: overlapResult.conflictingShift.name,
          startTime: overlapResult.conflictingShift.startTime,
          endTime: overlapResult.conflictingShift.endTime,
          daysOfWeek: overlapResult.conflictingShift.daysOfWeek
        },
        sharedDays: overlapResult.sharedDays
      });
    }

    const shift = new Shift({
      bus: busId,
      route: route || bus.assignedRoute || null,
      name: name ? name.trim() : `Shift ${validation.sanitized.startTime}-${validation.sanitized.endTime}`,
      daysOfWeek: validation.sanitized.daysOfWeek,
      startTime: validation.sanitized.startTime,
      endTime: validation.sanitized.endTime,
      timezone: timezone || 'Asia/Kolkata',
      active: active !== undefined ? Boolean(active) : true
    });

    await shift.save();

    const populated = await Shift.findById(shift._id)
      .populate('bus', 'busNumber liveStatus')
      .populate('route', 'name displayName');

    res.status(201).json({
      message: 'Shift schedule created successfully',
      shift: populated
    });
  } catch (error) {
    console.error('[Create Shift Error]:', error);
    res.status(500).json({ message: 'Server error creating shift', error: error.message });
  }
};

/**
 * Admin: List shifts per bus or all shifts with optional filters.
 */
exports.listShifts = async (req, res) => {
  try {
    const busId = req.params.busId || req.query.busId || req.query.bus;
    const query = {};

    if (busId) {
      query.bus = busId;
    }

    if (req.query.active !== undefined) {
      query.active = req.query.active === 'true';
    }

    const shifts = await Shift.find(query)
      .populate('bus', 'busNumber liveStatus assignedRoute')
      .populate('route', 'name displayName')
      .sort({ startTime: 1 });

    res.status(200).json({
      count: shifts.length,
      shifts
    });
  } catch (error) {
    console.error('[List Shifts Error]:', error);
    res.status(500).json({ message: 'Server error listing shifts', error: error.message });
  }
};

/**
 * Admin: Get a single shift by ID.
 */
exports.getShift = async (req, res) => {
  try {
    const shift = await Shift.findById(req.params.id)
      .populate('bus', 'busNumber liveStatus assignedRoute')
      .populate('route', 'name displayName');

    if (!shift) {
      return res.status(404).json({ message: 'Shift schedule not found' });
    }

    res.status(200).json({ shift });
  } catch (error) {
    console.error('[Get Shift Error]:', error);
    res.status(500).json({ message: 'Server error fetching shift', error: error.message });
  }
};

/**
 * Admin: Update an existing shift schedule.
 * Performs overlap checks excluding the current shift.
 */
exports.updateShift = async (req, res) => {
  try {
    const shift = await Shift.findById(req.params.id);
    if (!shift) {
      return res.status(404).json({ message: 'Shift schedule not found' });
    }

    const { name, startTime, endTime, daysOfWeek, route, active, timezone, busId } = req.body;

    const targetBusId = busId || shift.bus;
    const targetStartTime = startTime !== undefined ? startTime : shift.startTime;
    const targetEndTime = endTime !== undefined ? endTime : shift.endTime;
    const targetDaysOfWeek = daysOfWeek !== undefined ? daysOfWeek : shift.daysOfWeek;
    const targetActive = active !== undefined ? Boolean(active) : shift.active;

    const validation = validateShiftInput({
      bus: targetBusId,
      startTime: targetStartTime,
      endTime: targetEndTime,
      daysOfWeek: targetDaysOfWeek
    });

    if (!validation.isValid) {
      return res.status(400).json({
        message: 'Invalid shift update parameters',
        errors: validation.errors
      });
    }

    // Check for overlap against other active shifts for this bus
    if (targetActive) {
      const existingShifts = await Shift.find({
        bus: targetBusId,
        active: true
      });

      const overlapResult = checkShiftOverlap(
        {
          startTime: validation.sanitized.startTime,
          endTime: validation.sanitized.endTime,
          daysOfWeek: validation.sanitized.daysOfWeek,
          active: true
        },
        existingShifts,
        shift._id
      );

      if (overlapResult.hasOverlap) {
        return res.status(409).json({
          message: 'Updated shift time overlaps with another active shift for this bus.',
          conflictingShift: {
            id: overlapResult.conflictingShift._id,
            name: overlapResult.conflictingShift.name,
            startTime: overlapResult.conflictingShift.startTime,
            endTime: overlapResult.conflictingShift.endTime,
            daysOfWeek: overlapResult.conflictingShift.daysOfWeek
          },
          sharedDays: overlapResult.sharedDays
        });
      }
    }

    shift.bus = targetBusId;
    shift.startTime = validation.sanitized.startTime;
    shift.endTime = validation.sanitized.endTime;
    shift.daysOfWeek = validation.sanitized.daysOfWeek;
    shift.active = targetActive;

    if (name !== undefined) shift.name = name.trim();
    if (route !== undefined) shift.route = route;
    if (timezone !== undefined) shift.timezone = timezone;

    await shift.save();

    const populated = await Shift.findById(shift._id)
      .populate('bus', 'busNumber liveStatus')
      .populate('route', 'name displayName');

    res.status(200).json({
      message: 'Shift schedule updated successfully',
      shift: populated
    });
  } catch (error) {
    console.error('[Update Shift Error]:', error);
    res.status(500).json({ message: 'Server error updating shift', error: error.message });
  }
};

/**
 * Admin: Delete a shift schedule.
 */
exports.deleteShift = async (req, res) => {
  try {
    const shift = await Shift.findByIdAndDelete(req.params.id);
    if (!shift) {
      return res.status(404).json({ message: 'Shift schedule not found' });
    }

    res.status(200).json({
      message: 'Shift schedule deleted successfully',
      id: req.params.id
    });
  } catch (error) {
    console.error('[Delete Shift Error]:', error);
    res.status(500).json({ message: 'Server error deleting shift', error: error.message });
  }
};
