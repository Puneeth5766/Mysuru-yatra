import React, { useState, useEffect } from 'react';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

const ALERT_TEMPLATES = [
  {
    name: 'Dasara Festival Shuttles',
    title: 'Dasara Festival Special Services',
    titleKn: 'ದಸರಾ ಹಬ್ಬದ ವಿಶೇಷ ಬಸ್ ಸೇವೆಗಳು',
    description: 'Special high-frequency electric bus shuttles operating between City Bus Stand and Chamundi Hill Temple until 11:00 PM.',
    descriptionKn: 'ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣ ಮತ್ತು ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ನಡುವೆ ರಾತ್ರಿ 11:00 ರವರೆಗೆ ಹೆಚ್ಚುವರಿ ವಿದ್ಯುತ್ ಬಸ್ ಸೇವೆಗಳು ಲಭ್ಯವಿದೆ.',
    severity: 'info',
    category: 'festival_special'
  },
  {
    name: 'KR Circle Diversion',
    title: 'Traffic Diversion near KR Circle',
    titleKn: 'ಕೆ.ಆರ್. ವೃತ್ತದ ಬಳಿ ಸಂಚಾರ ಮಾರ್ಗ ಬದಲಾವಣೆ',
    description: 'Buses will divert via Sayyaji Rao Road due to smart-city pavement work near Mysore Palace North Gate.',
    descriptionKn: 'ಅರಮನೆ ಉತ್ತರ ದ್ವಾರದ ಬಳಿ ಸ್ಮಾರ್ಟ್ ಸಿಟಿ ಕಾಮಗಾರಿಯ ಕಾರಣ ಬಸ್‌ಗಳು ಸಯ್ಯಾಜಿ ರಾವ್ ರಸ್ತೆ ಮೂಲಕ ಸಂಚರಿಸಲಿವೆ.',
    severity: 'warning',
    category: 'diversion'
  },
  {
    name: 'Heavy Monsoon Rain Advisory',
    title: 'Monsoon Rain & Wet Road Advisory',
    titleKn: 'ಭಾರೀ ಮಳೆ ಮತ್ತು ಜಾಗರೂಕತೆಯ ಸಂಚಾರ ಮುನ್ಸೂಚನೆ',
    description: 'Reduced speeds and minor 5-10 minute delays across all corridors due to heavy downpours and waterlogging.',
    descriptionKn: 'ಭಾರೀ ಮಳೆಯ ಕಾರಣ ಎಲ್ಲಾ ಮಾರ್ಗಗಳಲ್ಲಿ ಬಸ್‌ಗಳು ಕಡಿಮೆ ವೇಗದಲ್ಲಿ ಸಂಚರಿಸುತ್ತಿದ್ದು, 5-10 ನಿಮಿಷಗಳ ವಿಳಂಬವಾಗಬಹುದು.',
    severity: 'warning',
    category: 'weather'
  },
  {
    name: 'Chamundi Hill Weekend Rush',
    title: 'Chamundi Hill Weekend Express Shuttles',
    titleKn: 'ಚಾಮುಂಡಿ ಬೆಟ್ಟ ವಾರಾಂತ್ಯದ ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಸೇವೆ',
    description: 'Non-stop express services every 10 minutes from City Bus Stand to Chamundi Hill Temple during peak puja hours.',
    descriptionKn: 'ಪೂಜಾ ಸಮಯದಲ್ಲಿ ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣದಿಂದ ಚಾಮುಂಡಿ ಬೆಟ್ಟಕ್ಕೆ ಪ್ರತಿ 10 ನಿಮಿಷಕ್ಕೊಮ್ಮೆ ತಡೆರಹಿತ ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಬಸ್‌ಗಳು ಲಭ್ಯವಿವೆ.',
    severity: 'info',
    category: 'festival_special'
  }
];

export default function AdminAlerts({ routes = [], token: propToken }) {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const [formData, setFormData] = useState({
    title: '',
    titleKn: '',
    description: '',
    descriptionKn: '',
    severity: 'info',
    category: 'general',
    route: '',
    expiresAt: ''
  });

  const token = propToken || localStorage.getItem('adminToken') || '';

  const fetchAlerts = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/api/admin/alerts`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setAlerts(data);
      } else {
        setError('Failed to fetch service alerts');
      }
    } catch (err) {
      console.error(err);
      setError('Network error fetching alerts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
  }, []);

  const handleApplyTemplate = (tmpl) => {
    setFormData(prev => ({
      ...prev,
      title: tmpl.title,
      titleKn: tmpl.titleKn,
      description: tmpl.description,
      descriptionKn: tmpl.descriptionKn,
      severity: tmpl.severity,
      category: tmpl.category
    }));
  };

  const handleCreateAlert = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!formData.title || !formData.description) {
      setError('Title and description are required.');
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/admin/alerts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          ...formData,
          route: formData.route || null,
          expiresAt: formData.expiresAt || null
        })
      });

      const json = await res.json();
      if (res.ok) {
        setSuccess('Service alert published successfully!');
        setFormData({
          title: '',
          titleKn: '',
          description: '',
          descriptionKn: '',
          severity: 'info',
          category: 'general',
          route: '',
          expiresAt: ''
        });
        fetchAlerts();
      } else {
        setError(json.message || 'Failed to create alert');
      }
    } catch (err) {
      setError('Network error while creating alert');
    }
  };

  const handleToggleActive = async (alert) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/alerts/${alert._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ active: !alert.active })
      });
      if (res.ok) {
        fetchAlerts();
      }
    } catch (err) {
      console.error('Error toggling alert status:', err);
    }
  };

  const handleDeleteAlert = async (id) => {
    if (!window.confirm('Are you sure you want to delete this service alert?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/alerts/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSuccess('Alert deleted successfully');
        fetchAlerts();
      }
    } catch (err) {
      console.error('Error deleting alert:', err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <span>📢</span>
            <span>Service Alerts & Passenger Advisories</span>
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            Broadcast live route disruptions, Dasara festival specials, and weather notices to passenger maps in English and Kannada.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchAlerts}
          className="px-3.5 py-1.5 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold rounded-lg shadow-xs transition cursor-pointer flex items-center gap-1.5"
        >
          <span>↻</span>
          <span>Refresh List</span>
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-950/40 border border-rose-800 text-rose-300 rounded-xl text-xs">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 bg-emerald-950/40 border border-emerald-800 text-emerald-300 rounded-xl text-xs">
          {success}
        </div>
      )}

      {/* Create Alert Form */}
      <div className="bg-slate-900 border border-slate-750 rounded-2xl p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
            <span>✍️</span>
            <span>Post New Service Alert</span>
          </h3>

          {/* Quick Templates */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-slate-400 mr-1">Presets:</span>
            {ALERT_TEMPLATES.map((tmpl, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleApplyTemplate(tmpl)}
                className="px-2 py-0.5 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition cursor-pointer"
              >
                {tmpl.name}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleCreateAlert} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Alert Title (English) *
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={e => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g. Dasara Festival Special Services"
                className="w-full bg-slate-850 border border-slate-700 rounded-lg p-2.5 text-slate-100 placeholder-slate-500 focus:outline-hidden focus:border-amber-500"
                required
              />
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Alert Title (ಕನ್ನಡ / Kannada)
              </label>
              <input
                type="text"
                value={formData.titleKn}
                onChange={e => setFormData({ ...formData, titleKn: e.target.value })}
                placeholder="e.g. ದಸರಾ ಹಬ್ಬದ ವಿಶೇಷ ಬಸ್ ಸೇವೆಗಳು"
                className="w-full bg-slate-850 border border-slate-700 rounded-lg p-2.5 text-slate-100 placeholder-slate-500 focus:outline-hidden focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Description (English) *
              </label>
              <textarea
                rows="2"
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
                placeholder="e.g. Special high-frequency electric shuttles operating..."
                className="w-full bg-slate-850 border border-slate-700 rounded-lg p-2.5 text-slate-100 placeholder-slate-500 focus:outline-hidden focus:border-amber-500"
                required
              />
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Description (ಕನ್ನಡ / Kannada)
              </label>
              <textarea
                rows="2"
                value={formData.descriptionKn}
                onChange={e => setFormData({ ...formData, descriptionKn: e.target.value })}
                placeholder="e.g. ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣ ಮತ್ತು ಚಾಮುಂಡಿ ಬೆಟ್ಟದ ನಡುವೆ..."
                className="w-full bg-slate-850 border border-slate-700 rounded-lg p-2.5 text-slate-100 placeholder-slate-500 focus:outline-hidden focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Severity</label>
              <select
                value={formData.severity}
                onChange={e => setFormData({ ...formData, severity: e.target.value })}
                className="w-full bg-slate-850 border border-slate-700 rounded-lg p-2.5 text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                <option value="info">ℹ️ Info / Festival Special</option>
                <option value="warning">⚠️ Warning / Diversion</option>
                <option value="critical">🚨 Critical Delay / Suspension</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Category</label>
              <select
                value={formData.category}
                onChange={e => setFormData({ ...formData, category: e.target.value })}
                className="w-full bg-slate-850 border border-slate-700 rounded-lg p-2.5 text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                <option value="general">General</option>
                <option value="festival_special">Festival Special</option>
                <option value="diversion">Route Diversion</option>
                <option value="delay">Congestion Delay</option>
                <option value="weather">Weather Notice</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Applicable Route</label>
              <select
                value={formData.route}
                onChange={e => setFormData({ ...formData, route: e.target.value })}
                className="w-full bg-slate-850 border border-slate-700 rounded-lg p-2.5 text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                <option value="">🌐 All Routes (Network-Wide)</option>
                {routes.map(r => (
                  <option key={r._id} value={r._id}>
                    {r.displayName || r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded-lg transition shadow-md cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>🚀</span>
                <span>Publish Alert</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Active Alerts List */}
      <div className="bg-slate-900 border border-slate-750 rounded-2xl p-5 shadow-lg space-y-3">
        <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
          <span>📋</span>
          <span>Existing Alerts ({alerts.length})</span>
        </h3>

        {loading ? (
          <div className="py-6 text-center text-slate-400 text-xs">Loading alerts...</div>
        ) : alerts.length === 0 ? (
          <div className="py-6 text-center text-slate-500 text-xs">
            No service alerts posted yet. Use the form above to announce disruptions or festival specials.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {alerts.map(alert => (
              <div key={alert._id} className="py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      alert.severity === 'critical' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' :
                      alert.severity === 'warning' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' :
                      'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    }`}>
                      {alert.severity}
                    </span>
                    <span className="font-bold text-white text-sm">
                      {alert.title}
                    </span>
                    {alert.titleKn && (
                      <span className="text-slate-400 font-medium">
                        ({alert.titleKn})
                      </span>
                    )}
                    <span className={`px-1.5 py-0.2 rounded text-[10px] font-medium ${
                      alert.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'
                    }`}>
                      {alert.active ? '● Active' : '○ Inactive'}
                    </span>
                  </div>

                  <p className="text-slate-300 mt-1">
                    {alert.description}
                  </p>
                  {alert.descriptionKn && (
                    <p className="text-slate-400 mt-0.5">
                      ಕನ್ನಡ: {alert.descriptionKn}
                    </p>
                  )}

                  <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-3">
                    <span>Scope: {alert.route ? (alert.route.displayName || alert.route.name) : 'Network-wide'}</span>
                    <span>•</span>
                    <span>Category: {alert.category}</span>
                    <span>•</span>
                    <span>Created: {new Date(alert.createdAt).toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    onClick={() => handleToggleActive(alert)}
                    className={`px-2.5 py-1 rounded font-semibold transition cursor-pointer ${
                      alert.active
                        ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {alert.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    onClick={() => handleDeleteAlert(alert._id)}
                    className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded font-semibold transition cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
