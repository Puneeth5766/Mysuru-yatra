const jwt = require('jsonwebtoken');
const Bus = require('../models/Bus');
const { JWT_SECRET } = require('../config/env');

module.exports = async function(req, res, next) {
  const authHeader = req.header('Authorization');
  if (!authHeader) {
    return res.status(401).json({ message: 'Authorization denied: No token provided' });
  }

  const token = authHeader.replace(/^Bearer\s+/i, '');

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (decoded.role !== 'driver' || !decoded.busId) {
      return res.status(401).json({ message: 'Authorization denied: Invalid driver token' });
    }

    // Check bus in database and include driverAccessCodeHash to verify if access code is still active
    const bus = await Bus.findById(decoded.busId).populate('assignedRoute').select('+driverAccessCodeHash');
    if (!bus) {
      return res.status(401).json({ message: 'Authorization denied: Assigned bus not found' });
    }

    if (!bus.driverAccessCodeHash) {
      return res.status(401).json({ message: 'Authorization denied: Driver access code has been revoked' });
    }

    // Attach bus and driver session info to request
    req.bus = bus;
    req.driver = decoded;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Driver session expired. Please sign in again with driver code.', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ message: 'Invalid driver token' });
  }
};
