const Alert = require('../models/Alert');

/**
 * Public: List all active, non-expired alerts.
 */
async function getPublicAlerts(req, res) {
  try {
    const query = { active: true };
    const now = new Date();
    
    // Filter out expired alerts if expiresAt is set
    query.$or = [
      { expiresAt: null },
      { expiresAt: { $gt: now } }
    ];

    if (req.query.routeId) {
      // Return alerts that apply to all routes (null) OR specifically to this route
      query.$or = [
        { route: null },
        { route: req.query.routeId }
      ];
    }

    const alerts = await Alert.find(query)
      .populate('route', 'name displayName')
      .sort({ createdAt: -1 });

    // Order by severity hierarchy: critical > warning > info
    const severityWeight = { critical: 3, warning: 2, info: 1 };
    alerts.sort((a, b) => (severityWeight[b.severity] || 0) - (severityWeight[a.severity] || 0));

    res.status(200).json(alerts);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch public alerts', error: error.message });
  }
}

/**
 * Admin: List all alerts with optional filter.
 */
async function getAdminAlerts(req, res) {
  try {
    const alerts = await Alert.find()
      .populate('route', 'name displayName')
      .sort({ createdAt: -1 });
    res.status(200).json(alerts);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch alerts', error: error.message });
  }
}

/**
 * Admin: Create a new service alert.
 */
async function createAlert(req, res) {
  try {
    const { title, titleKn, description, descriptionKn, severity, category, route, expiresAt } = req.body;

    if (!title || !description) {
      return res.status(400).json({ message: 'Title and description are required.' });
    }

    const alert = await Alert.create({
      title: title.trim(),
      titleKn: titleKn ? titleKn.trim() : '',
      description: description.trim(),
      descriptionKn: descriptionKn ? descriptionKn.trim() : '',
      severity: severity || 'info',
      category: category || 'general',
      route: route || null,
      createdBy: req.admin?.username || 'admin',
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      active: true
    });

    const populated = await Alert.findById(alert._id).populate('route', 'name displayName');
    res.status(201).json({ message: 'Service alert posted successfully', alert: populated });
  } catch (error) {
    res.status(400).json({ message: 'Could not create alert', error: error.message });
  }
}

/**
 * Admin: Update an existing alert.
 */
async function updateAlert(req, res) {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert) {
      return res.status(404).json({ message: 'Alert not found' });
    }

    const { title, titleKn, description, descriptionKn, severity, category, route, expiresAt, active } = req.body;

    if (title !== undefined) alert.title = title.trim();
    if (titleKn !== undefined) alert.titleKn = titleKn.trim();
    if (description !== undefined) alert.description = description.trim();
    if (descriptionKn !== undefined) alert.descriptionKn = descriptionKn.trim();
    if (severity !== undefined) alert.severity = severity;
    if (category !== undefined) alert.category = category;
    if (route !== undefined) alert.route = route || null;
    if (expiresAt !== undefined) alert.expiresAt = expiresAt ? new Date(expiresAt) : null;
    if (active !== undefined) alert.active = Boolean(active);

    await alert.save();
    const populated = await Alert.findById(alert._id).populate('route', 'name displayName');
    res.status(200).json({ message: 'Service alert updated', alert: populated });
  } catch (error) {
    res.status(400).json({ message: 'Could not update alert', error: error.message });
  }
}

/**
 * Admin: Delete an alert.
 */
async function deleteAlert(req, res) {
  try {
    const alert = await Alert.findByIdAndDelete(req.params.id);
    if (!alert) {
      return res.status(404).json({ message: 'Alert not found' });
    }
    res.status(200).json({ message: 'Alert deleted successfully', id: req.params.id });
  } catch (error) {
    res.status(500).json({ message: 'Could not delete alert', error: error.message });
  }
}

module.exports = {
  getPublicAlerts,
  getAdminAlerts,
  createAlert,
  updateAlert,
  deleteAlert
};
