const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');

module.exports = function(req, res, next) {
  // Get token from header
  const authHeader = req.header('Authorization');
  if (!authHeader) {
    return res.status(401).json({ message: 'No token, authorization denied' });
  }
  
  const token = authHeader.replace(/^Bearer\s+/i, '');

  try {
    // Verify token
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded; // add admin payload to request
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expired. Please log in again.', code: 'TOKEN_EXPIRED' });
    }
    res.status(401).json({ message: 'Token is not valid' });
  }
};
