let ioInstance = null;

exports.init = (io) => {
  ioInstance = io;
};

exports.getIo = () => {
  return ioInstance;
};

/**
 * Broadcasts location updates through the standard Socket.IO event 'busLocationUpdate'
 * @param {Object} payload 
 */
exports.broadcastLocationUpdate = (payload) => {
  if (ioInstance) {
    ioInstance.emit('busLocationUpdate', payload);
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
