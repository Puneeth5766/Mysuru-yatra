const alertService = require('../services/alertService');

/**
 * Admin: List driver-monitoring alerts with filtering & pagination.
 * Filters: status (open, acknowledged, resolved), type, bus, startDate, endDate, page, limit.
 */
exports.listAlerts = async (req, res) => {
  try {
    const { status, type, bus, startDate, endDate, page, limit } = req.query;

    const result = await alertService.list({
      status,
      type,
      bus,
      startDate,
      endDate,
      page,
      limit
    });

    res.status(200).json(result);
  } catch (error) {
    console.error('[List Monitoring Alerts Error]:', error);
    res.status(500).json({ message: 'Server error listing alerts', error: error.message });
  }
};

/**
 * Admin: Acknowledge an open alert.
 */
exports.acknowledgeAlert = async (req, res) => {
  try {
    const adminIdentifier = req.admin?.id || req.admin?.email || req.admin?.name || 'admin';
    const alert = await alertService.acknowledge(req.params.id, adminIdentifier);

    res.status(200).json({
      message: 'Alert acknowledged successfully',
      alert
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ message: error.message });
  }
};

/**
 * Admin: Resolve an open or acknowledged alert manually.
 */
exports.resolveAlert = async (req, res) => {
  try {
    const adminIdentifier = req.admin?.id || req.admin?.email || req.admin?.name || 'admin';
    const { resolvedReason = 'manual' } = req.body;

    const alert = await alertService.resolve(req.params.id, {
      resolvedReason,
      adminIdentifier
    });

    res.status(200).json({
      message: 'Alert resolved successfully',
      alert
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ message: error.message });
  }
};

/**
 * Admin Dev/Demo Fault Simulation:
 * Allows authorized admins to simulate all 4 fault conditions:
 * 'trip_not_started', 'signal_lost', 'gps_off_early', 'permission_denied', 'recover'.
 * Protected by Admin JWT — inaccessible to passengers.
 */
exports.simulateFault = async (req, res) => {
  try {
    const { busId, faultType } = req.body;
    if (!busId || !faultType) {
      return res.status(400).json({ message: 'busId and faultType are required.' });
    }

    const watchdogService = require('../services/watchdogService');
    const result = await watchdogService.simulateDemoFault({ busId, faultType });

    res.status(200).json({
      message: `Demo fault '${faultType}' simulated successfully.`,
      result
    });
  } catch (error) {
    console.error('[Simulate Demo Fault Error]:', error);
    res.status(500).json({ message: error.message });
  }
};
