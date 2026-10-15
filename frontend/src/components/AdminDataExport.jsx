import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function AdminDataExport({ token }) {
  const { t } = useLanguage();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(null); // type or 'all'

  const fetchSummary = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/export`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSummary(await res.json());
      }
    } catch (err) {
      console.error('Failed to load export summary', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, [token]);

  const handleDownload = async (type, format = 'csv') => {
    setDownloading(`${type}-${format}`);
    try {
      const url = `${API_BASE}/api/admin/export/${type}?format=${format}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!res.ok) throw new Error('Download failed');

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `mysuru_yatra_${type}_${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      alert(`Export error: ${err.message}`);
    } finally {
      setDownloading(null);
    }
  };

  const DATASETS = [
    {
      id: 'fleet',
      title: 'Fleet & Vehicle Telemetry',
      titleKn: 'ಫ್ಲೀಟ್ ಮತ್ತು ವಾಹನ ಟೆಲಿಮೆಟ್ರಿ',
      icon: '🚍',
      description: 'Complete operational registry of all transit buses, operating modes (live, simulated, offline), assigned routes, driver assignments, and live speeds.',
      columns: ['Bus Unit ID', 'Capacity', 'Operating Mode', 'Assigned Route', 'Driver Name & Badge', 'Speed (km/h)', 'Coordinates', 'Driver Code Active', 'Last Ping Time'],
      badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200'
    },
    {
      id: 'drivers',
      title: 'Driver Roster & Shift Assignments',
      titleKn: 'ಚಾಲಕರ ಪಟ್ಟಿ ಮತ್ತು ಪಾಳಿ ನಿಯೋಜನೆಗಳು',
      icon: '👨‍✈️',
      description: 'Official KSRTC driver roster including employee badges, Kannada names, phone numbers, driving license credentials, shifts, and assigned units.',
      columns: ['Badge Number', 'Driver Name (EN & KN)', 'Phone', 'License Number', 'Shift', 'Duty Status', 'Assigned Bus', 'Experience (Yrs)', 'Emergency Contact'],
      badgeColor: 'bg-purple-50 text-purple-800 border-purple-200'
    },
    {
      id: 'trips',
      title: 'GPS Telemetry & Driver Trips',
      titleKn: 'ಜಿಪಿಎಸ್ ಟೆಲಿಮೆಟ್ರಿ ಮತ್ತು ಚಾಲಕರ ಪ್ರವಾಸಗಳು',
      icon: '📡',
      description: 'Comprehensive audit log of driver-phone trips, timestamped GPS ping ingestion volumes, trip durations, and outcome statuses.',
      columns: ['Trip ID', 'Bus Number', 'Route', 'Start Time', 'End Time', 'Duration (sec)', 'Ping Count', 'Telemetry Source', 'Status'],
      badgeColor: 'bg-sky-50 text-sky-800 border-sky-200'
    },
    {
      id: 'bookings',
      title: 'Passenger Bookings & Fare Revenue',
      titleKn: 'ಪ್ರಯಾಣಿಕರ ಬುಕಿಂಗ್ ಮತ್ತು ದರ ಆದಾಯ',
      icon: '🎟️',
      description: 'Passenger ticket booking manifest with QR references, distance-based fare revenue calculations, boarding stops, and conductor validation timestamps.',
      columns: ['Reference Code', 'Passenger Name', 'Phone', 'Route', 'Boarding & Dest Stop', 'Distance (km)', 'Fare (INR)', 'Seats', 'Validation Status'],
      badgeColor: 'bg-amber-50 text-amber-800 border-amber-200'
    },
    {
      id: 'alerts',
      title: 'Service Alerts & Public Advisories',
      titleKn: 'ಸಾರಿಗೆ ಪ್ರಕಟಣೆಗಳು ಮತ್ತು ಸಲಹೆಗಳು',
      icon: '📢',
      description: 'Bilingual archive of public service alerts, Dasara festival specials, weather warnings, and route diversions broadcasted to commuters.',
      columns: ['Alert ID', 'Title (EN & KN)', 'Severity', 'Category', 'Route Scope', 'Active Status', 'Created At', 'Description (EN & KN)'],
      badgeColor: 'bg-rose-50 text-rose-800 border-rose-200'
    },
    {
      id: 'stops',
      title: 'Transit Network Stops Inventory',
      titleKn: 'ಸಾರಿಗೆ ಜಾಲದ ನಿಲ್ದಾಣಗಳ ಪಟ್ಟಿ',
      icon: '🚏',
      description: 'Official catalog of all transit stops mapped across Mysore corridors, including Kannada landmark names, GPS coordinates, and route chainage.',
      columns: ['Route Name', 'Stop Sequence', 'Stop Name (EN & KN)', 'Latitude', 'Longitude', 'Chainage (m)'],
      badgeColor: 'bg-indigo-50 text-indigo-800 border-indigo-200'
    }
  ];

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h2 className="text-xl font-black text-gray-900 flex items-center gap-2">
            <span>📊</span>
            <span>{t('admin_export_title')}</span>
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            {t('admin_export_desc')}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => handleDownload('all', 'json')}
            disabled={downloading === 'all-json'}
            className="px-4 py-2 bg-gray-900 hover:bg-black text-white font-bold rounded-xl text-xs transition shadow-sm cursor-pointer flex items-center gap-1.5"
          >
            <span>📦</span>
            <span>{downloading === 'all-json' ? 'Exporting...' : 'Export Complete Backup (JSON)'}</span>
          </button>
          <button
            onClick={fetchSummary}
            className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition cursor-pointer"
            title="Refresh Counts"
          >
            ↻
          </button>
        </div>
      </div>

      {/* CALLOUT BOX FOR RESEARCH TRANPARENCY */}
      <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 leading-relaxed flex items-start gap-3">
        <span className="text-xl mt-0.5">ℹ️</span>
        <div>
          <strong className="font-bold">Research Data Integrity & Compatibility Note:</strong> All CSV exports are generated strictly adhering to RFC 4180 standards and prepended with a <strong>UTF-8 Byte Order Mark (BOM)</strong>. This guarantees that Kannada text (ಕನ್ನಡ) for stops, alerts, and driver names renders accurately in Microsoft Excel, LibreOffice Calc, and Google Sheets without encoding glitches.
        </div>
      </div>

      {/* DATASET EXPORT CARDS GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {DATASETS.map((ds) => {
          const summaryItem = summary?.datasets?.find(d => d.type === ds.id);
          const count = summaryItem?.count !== undefined ? summaryItem.count : null;

          return (
            <div
              key={ds.id}
              className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl">{ds.icon}</span>
                    <div>
                      <h3 className="font-black text-gray-900 text-sm">{ds.title}</h3>
                      <div className="text-[11px] text-gray-400 font-normal">{ds.titleKn}</div>
                    </div>
                  </div>
                  {count !== null && (
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold font-mono border ${ds.badgeColor}`}>
                      {count.toLocaleString()} records
                    </span>
                  )}
                </div>

                <p className="text-xs text-gray-600 mb-4 leading-relaxed">
                  {ds.description}
                </p>

                <div className="mb-4">
                  <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                    Included Columns ({ds.columns.length})
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {ds.columns.map((col, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] bg-gray-100 text-gray-700 px-2 py-0.5 rounded font-medium"
                      >
                        {col}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* ACTION BUTTONS */}
              <div className="pt-3 border-t border-gray-100 flex gap-2">
                <button
                  onClick={() => handleDownload(ds.id, 'csv')}
                  disabled={downloading === `${ds.id}-csv`}
                  className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <span>📥</span>
                  <span>{downloading === `${ds.id}-csv` ? 'Exporting...' : 'Export CSV (Excel)'}</span>
                </button>
                <button
                  onClick={() => handleDownload(ds.id, 'json')}
                  disabled={downloading === `${ds.id}-json`}
                  className="px-3.5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1"
                >
                  <span>JSON</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
