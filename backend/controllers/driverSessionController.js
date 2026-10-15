const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Bus = require('../models/Bus');
const { recordLoginFailure, resetLoginFailures } = require('../middleware/rateLimiter');
const { JWT_SECRET, JWT_DRIVER_EXPIRY } = require('../config/env');

// Precomputed dummy hash for constant-time comparison when bus doesn't exist
const DUMMY_HASH = '$2b$10$v0Z6oI2eBwVpQp7O1M5H/eLgB9LwGZ5h7M5L/eLgB9LwGZ5h7M5L.';

/**
 * Public driver session authentication endpoint.
 * Accepts bus identifier (busNumber or busId) and driverCode.
 * Prevents enumeration of buses and applies lockout on repeated failures.
 */
exports.createSession = async (req, res) => {
  try {
    const { busIdentifier, driverCode } = req.body;

    if (!busIdentifier || !driverCode) {
      return res.status(400).json({ message: 'Both bus identifier and driver code are required' });
    }

    const cleanIdentifier = String(busIdentifier).trim();
    // Normalize code by trimming and converting to uppercase
    const cleanCode = String(driverCode).trim().toUpperCase();

    // Query bus by ID or busNumber
    let busQuery = { busNumber: { $regex: new RegExp(`^${cleanIdentifier}$`, 'i') } };
    if (mongoose.Types.ObjectId.isValid(cleanIdentifier)) {
      busQuery = { $or: [{ _id: cleanIdentifier }, busQuery] };
    }

    const bus = await Bus.findOne(busQuery).populate('assignedRoute').select('+driverAccessCodeHash');

    if (!bus || !bus.driverAccessCodeHash) {
      // Execute dummy comparison to mitigate timing attacks
      await bcrypt.compare(cleanCode, DUMMY_HASH);
      recordLoginFailure(req.lockoutKey);
      return res.status(401).json({ message: 'Invalid bus identifier or driver access code' });
    }

    // Try comparing directly (with hyphen or without)
    let isMatch = await bcrypt.compare(cleanCode, bus.driverAccessCodeHash);
    if (!isMatch && cleanCode.includes('-')) {
      isMatch = await bcrypt.compare(cleanCode.replace(/-/g, ''), bus.driverAccessCodeHash);
    } else if (!isMatch && !cleanCode.includes('-') && cleanCode.length === 8) {
      const formatted = `${cleanCode.slice(0, 4)}-${cleanCode.slice(4)}`;
      isMatch = await bcrypt.compare(formatted, bus.driverAccessCodeHash);
    }

    if (!isMatch) {
      recordLoginFailure(req.lockoutKey);
      return res.status(401).json({ message: 'Invalid bus identifier or driver access code' });
    }

    // Authentication succeeded: clear failure counter
    resetLoginFailures(req.lockoutKey);

    const token = jwt.sign(
      {
        busId: bus._id.toString(),
        busNumber: bus.busNumber,
        role: 'driver'
      },
      JWT_SECRET,
      { expiresIn: JWT_DRIVER_EXPIRY }
    );

    console.log(`[Driver Auth] Driver successfully opened session for Bus ${bus.busNumber}`);

    res.status(200).json({
      message: 'Driver session authenticated successfully',
      token,
      expiresIn: '12h',
      bus: {
        id: bus._id,
        busNumber: bus.busNumber,
        assignedRoute: bus.assignedRoute,
        liveStatus: bus.liveStatus
      }
    });
  } catch (error) {
    console.error('[Driver Session Error]:', error);
    res.status(500).json({ message: 'Server error creating driver session', error: error.message });
  }
};
