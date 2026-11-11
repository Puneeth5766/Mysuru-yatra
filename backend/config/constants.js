// Shared constants for the Mysore Yatra smart bus tracking application

const monitoringConfig = require('./monitoringConfig');

const constants = {
  BUS_SPEED_KMH: Number(process.env.BUS_SPEED_KMH) || 25,
  MAX_ACCURACY_METERS: Number(process.env.MAX_ACCURACY_METERS) || 50,
  MAX_SPEED_KMH: Number(process.env.MAX_SPEED_KMH) || 120,
  SIGNAL_LOST_THRESHOLD_SEC: Number(process.env.SIGNAL_LOST_THRESHOLD_SEC) || monitoringConfig.SIGNAL_LOST_SECONDS,
  AUTO_END_THRESHOLD_SEC: Number(process.env.AUTO_END_THRESHOLD_SEC) || 300,
  PING_RATE_LIMIT_INTERVAL_SEC: Number(process.env.PING_RATE_LIMIT_INTERVAL_SEC) || 2,
  ...monitoringConfig
};

module.exports = constants;
