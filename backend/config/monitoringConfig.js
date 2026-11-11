/**
 * Configuration module for Driver Monitoring & Alerts, and Passenger Stop Proximity Alerts.
 * Contains thresholds with environment overrides and sensible defaults.
 */

const monitoringConfig = {
  // Grace period before raising TRIP_NOT_STARTED alert for an active shift
  LATE_START_GRACE_MINUTES: Number(process.env.LATE_START_GRACE_MINUTES) || 10,

  // Silence threshold before raising SIGNAL_LOST alert during an active trip
  SIGNAL_LOST_SECONDS: Number(process.env.SIGNAL_LOST_SECONDS) || 60,

  // Grace period before shift end: if trip ends or pings cease earlier than this, flag GPS_OFF_EARLY
  EARLY_END_GRACE_MINUTES: Number(process.env.EARLY_END_GRACE_MINUTES) || 10,

  // Watchdog monitoring evaluation cycle interval
  WATCHDOG_INTERVAL_SECONDS: Number(process.env.WATCHDOG_INTERVAL_SECONDS) || 15,

  // Server startup grace period to suppress false alert burst on reboot
  STARTUP_GRACE_SECONDS: Number(process.env.STARTUP_GRACE_SECONDS) || 45,

  // Target operations timezone for shift schedule evaluation
  TIMEZONE: process.env.MONITORING_TIMEZONE || 'Asia/Kolkata',

  // Passenger Stop-Proximity Alert Thresholds
  // "Leave now / Get ready to get off" high-contrast urgent alert trigger distance
  STOP_ALERT_TRIGGER_METERS: Number(process.env.STOP_ALERT_TRIGGER_METERS) || 100,

  // Gentle advance warning trigger distance so passenger is prepared
  STOP_APPROACHING_TRIGGER_METERS: Number(process.env.STOP_APPROACHING_TRIGGER_METERS) || 400,

  // In-memory anonymous passenger stop watch subscription TTL (seconds)
  STOP_SUBSCRIPTION_TTL_SECONDS: Number(process.env.STOP_SUBSCRIPTION_TTL_SECONDS) || 1800
};

module.exports = monitoringConfig;
