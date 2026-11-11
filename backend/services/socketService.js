const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');
const stopAlertService = require('./stopAlertService');

let ioInstance = null;

const ADMIN_ROOM = 'admin-alerts';

exports.init = (io) => {
  ioInstance = io;
  stopAlertService.setIo(io);

  io.on('connection', (socket) => {
    // Check if client provided admin JWT in handshake auth
    const authHeader = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
    if (authHeader) {
      try {
        const token = String(authHeader).replace(/^Bearer\s+/i, '');
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded && decoded.role !== 'driver') {
          socket.join(ADMIN_ROOM);
          socket.isAdmin = true;
        }
      } catch (err) {
        // Not a valid admin token; remains unauthenticated passenger socket
      }
    }

    // Support runtime admin authentication event
    socket.on('authenticate:admin', (data, callback) => {
      try {
        const tokenStr = (data && data.token) ? data.token.replace(/^Bearer\s+/i, '') : '';
        const decoded = jwt.verify(tokenStr, JWT_SECRET);
        if (decoded.role === 'driver') {
          if (typeof callback === 'function') callback({ success: false, message: 'Driver tokens cannot join admin channel' });
          return socket.emit('auth:error', { message: 'Driver tokens cannot join admin channel' });
        }
        socket.join(ADMIN_ROOM);
        socket.isAdmin = true;
        if (typeof callback === 'function') callback({ success: true, room: ADMIN_ROOM });
        socket.emit('admin:authenticated', { success: true, room: ADMIN_ROOM });
      } catch (err) {
        if (typeof callback === 'function') callback({ success: false, message: 'Invalid admin token' });
        socket.emit('auth:error', { message: 'Invalid admin token' });
      }
    });

    // Passenger Stop-Proximity Alert: Watch Stop
    socket.on('passenger:watch_stop', async (data, callback) => {
      try {
        const result = await stopAlertService.subscribe({
          socketId: socket.id,
          clientId: data.clientId,
          busId: data.busId,
          routeId: data.routeId,
          stopId: data.stopId,
          stopName: data.stopName,
          stopNameKannada: data.stopNameKannada,
          stopChainage: data.stopChainage,
          routeVertices: data.routeVertices
        });
        if (typeof callback === 'function') callback(result);
      } catch (err) {
        if (typeof callback === 'function') callback({ success: false, message: err.message });
      }
    });

    // Passenger Stop-Proximity Alert: Unwatch Stop
    socket.on('passenger:unwatch_stop', (data, callback) => {
      try {
        const result = stopAlertService.unsubscribe({
          socketId: socket.id,
          clientId: data?.clientId,
          stopId: data?.stopId
        });
        if (typeof callback === 'function') callback(result);
      } catch (err) {
        if (typeof callback === 'function') callback({ success: false, message: err.message });
      }
    });

    // Disconnect cleanup for passenger stop alerts
    socket.on('disconnect', () => {
      stopAlertService.removeSocket(socket.id);
    });
  });
};

exports.getIo = () => {
  return ioInstance;
};

/**
 * Broadcasts location updates through the standard Socket.IO event 'busLocationUpdate'
 * Also feeds the stopAlertService to check passenger stop proximity.
 * @param {Object} payload 
 */
exports.broadcastLocationUpdate = (payload) => {
  if (ioInstance) {
    ioInstance.emit('busLocationUpdate', payload);
  }
  // Feed stop proximity alert evaluator
  try {
    stopAlertService.handleBusLocationUpdate(payload);
  } catch (err) {
    console.error('[StopAlert] Error processing bus location update:', err.message);
  }
};

/**
 * Broadcasts bus live status updates through 'busStatusUpdate'
 * @param {Object} payload 
 */
exports.broadcastStatusUpdate = (payload) => {
  if (ioInstance) {
    ioInstance.emit('busStatusUpdate', payload);
  }
};

/**
 * Broadcasts trip lifecycle updates through 'tripUpdate'
 * @param {Object} payload
 */
exports.broadcastTripUpdate = (payload) => {
  if (ioInstance) {
    ioInstance.emit('tripUpdate', payload);
  }
};

/**
 * Emits an alert event ONLY to authenticated admin sockets in the 'admin-alerts' room.
 * Passengers never receive these events.
 * @param {string} eventName - e.g. 'alert:raised', 'alert:acknowledged', 'alert:resolved'
 * @param {Object} payload
 */
exports.emitAdminAlert = (eventName, payload) => {
  if (ioInstance) {
    ioInstance.to(ADMIN_ROOM).emit(eventName, payload);
  }
};

exports.ADMIN_ROOM = ADMIN_ROOM;
