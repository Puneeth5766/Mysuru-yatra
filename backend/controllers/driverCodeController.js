const crypto = require('crypto');
const bcrypt = require('bcrypt');
const Bus = require('../models/Bus');
const Trip = require('../models/Trip');
const socketService = require('../services/socketService');

// Character set without ambiguous characters (no 0, O, 1, I, L)
const CODE_CHARACTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function generateRandomCode(length = 8) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_CHARACTERS[bytes[i] % CODE_CHARACTERS.length];
  }
  // Format as 4-4 for readability on phone: e.g. "K8N2-P7W9"
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * Generate a new driver access code for a bus (Admin only)
 * Stores only the bcrypt hash. Returns plain code once.
 */
exports.generateDriverCode = async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.id);
    if (!bus) {
      return res.status(404).json({ message: 'Bus not found' });
    }

    const plainCode = generateRandomCode(8);
    const saltRounds = 10;
    const hash = await bcrypt.hash(plainCode, saltRounds);

    bus.driverAccessCodeHash = hash;
    bus.driverCodeCreatedAt = new Date();
    bus.hasDriverCode = true;
    await bus.save();

    console.log(`[Driver Code Generated] New driver code generated for Bus ${bus.busNumber}`);

    // Return plain code ONLY once
    res.status(200).json({
      message: 'Driver access code generated successfully. Please copy it now as it will not be displayed again.',
      busId: bus._id,
      busNumber: bus.busNumber,
      driverCode: plainCode,
      createdAt: bus.driverCodeCreatedAt
    });
  } catch (error) {
    console.error('[Driver Code Generation Error]:', error);
    res.status(500).json({ message: 'Server error generating driver code', error: error.message });
  }
};

/**
 * Revoke existing driver access code for a bus (Admin only)
 */
exports.revokeDriverCode = async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.id);
    if (!bus) {
      return res.status(404).json({ message: 'Bus not found' });
    }

    bus.driverAccessCodeHash = null;
    bus.driverCodeCreatedAt = null;
    bus.hasDriverCode = false;

    // If bus had an active trip, end it and return to simulated
    const activeTrip = await Trip.findOne({ bus: bus._id, status: 'active' });
    if (activeTrip) {
      activeTrip.status = 'ended';
      activeTrip.endTime = new Date();
      await activeTrip.save();

      bus.liveStatus = 'simulated';
      console.log(`[Trip End on Code Revoke] Bus ${bus.busNumber} active trip ${activeTrip._id} ended because access code was revoked.`);

      socketService.broadcastStatusUpdate({
        busId: bus._id.toString(),
        busNumber: bus.busNumber,
        liveStatus: 'simulated',
        source: 'simulated',
        timestamp: new Date()
      });
    }

    await bus.save();
    console.log(`[Driver Code Revoked] Driver code revoked for Bus ${bus.busNumber}`);

    res.status(200).json({
      message: 'Driver access code revoked successfully',
      busId: bus._id,
      busNumber: bus.busNumber
    });
  } catch (error) {
    console.error('[Driver Code Revoke Error]:', error);
    res.status(500).json({ message: 'Server error revoking driver code', error: error.message });
  }
};
