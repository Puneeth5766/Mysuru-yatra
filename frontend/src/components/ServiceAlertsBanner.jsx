import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function ServiceAlertsBanner({ routeId = null, onOpenModal }) {
  const { language, t } = useLanguage();
  const [alerts, setAlerts] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isDismissed, setIsDismissed] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState(null);

  const fetchAlerts = async () => {
    try {
      const url = routeId
        ? `http://localhost:5000/api/public/alerts?routeId=${routeId}`
        : 'http://localhost:5000/api/public/alerts';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setAlerts(data);
      }
    } catch (err) {
      console.error('Error fetching service alerts:', err);
    }
  };

  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(fetchAlerts, 30000);
    return () => clearInterval(interval);
  }, [routeId]);

  useEffect(() => {
    if (alerts.length <= 1) return;
    const rotate = setInterval(() => {
      setCurrentIndex(prev => (prev + 1) % alerts.length);
    }, 6000);
    return () => clearInterval(rotate);
  }, [alerts]);

  if (isDismissed || alerts.length === 0) return null;

  const currentAlert = alerts[currentIndex] || alerts[0];

  // Helper for alert severity colors
  const getSeverityStyle = (severity) => {
    switch (severity) {
      case 'critical':
        return {
          bg: 'bg-rose-950/80 border-rose-600/60 text-rose-200',
          badge: 'bg-rose-600 text-white',
          icon: '🚨'
        };
      case 'warning':
        return {
          bg: 'bg-amber-950/80 border-amber-600/60 text-amber-200',
          badge: 'bg-amber-600 text-slate-950 font-bold',
          icon: '⚠️'
        };
      default:
        return {
          bg: 'bg-sky-950/80 border-sky-600/60 text-sky-200',
          badge: 'bg-sky-600 text-white',
          icon: 'ℹ️'
        };
    }
  };

  const style = getSeverityStyle(currentAlert.severity);
  const displayTitle = (language === 'kn' && currentAlert.titleKn) ? currentAlert.titleKn : currentAlert.title;
  const displayDesc = (language === 'kn' && currentAlert.descriptionKn) ? currentAlert.descriptionKn : currentAlert.description;

  return (
    <>
      <div className={`mx-3 sm:mx-6 my-2 p-2.5 sm:p-3 rounded-xl border backdrop-blur-md shadow-lg transition-all duration-300 flex items-center justify-between gap-3 text-xs sm:text-sm z-30 ${style.bg}`}>
        <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
          <span className="text-base sm:text-lg shrink-0">{style.icon}</span>
          <span className={`px-2 py-0.5 rounded text-[10px] font-black tracking-wide uppercase shrink-0 ${style.badge}`}>
            {currentAlert.severity}
          </span>
          <div className="truncate flex-1">
            <span className="font-bold text-white mr-1.5">{displayTitle}:</span>
            <span className="opacity-90">{displayDesc}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setSelectedAlert(currentAlert)}
            className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded text-xs font-semibold transition cursor-pointer"
          >
            {t('view_details')}
          </button>
          {alerts.length > 1 && (
            <span className="text-[10px] opacity-70 px-1 hidden sm:inline">
              {currentIndex + 1}/{alerts.length}
            </span>
          )}
          <button
            onClick={() => setIsDismissed(true)}
            className="p-1 hover:bg-white/10 rounded text-slate-400 hover:text-white transition cursor-pointer"
            title="Dismiss"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Alert Details Modal */}
      {selectedAlert && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 max-w-md w-full rounded-2xl p-5 shadow-2xl relative text-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{getSeverityStyle(selectedAlert.severity).icon}</span>
                <div>
                  <h3 className="font-bold text-lg text-white">
                    {(language === 'kn' && selectedAlert.titleKn) ? selectedAlert.titleKn : selectedAlert.title}
                  </h3>
                  <span className="text-xs text-slate-400 uppercase tracking-wider">
                    {selectedAlert.category.replace('_', ' ')} • {t('service_alerts')}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedAlert(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 text-sm leading-relaxed mb-4">
              <p className="text-slate-200">
                {(language === 'kn' && selectedAlert.descriptionKn) ? selectedAlert.descriptionKn : selectedAlert.description}
              </p>
              {language === 'kn' && selectedAlert.description && (
                <p className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800">
                  <strong className="text-slate-500">English:</strong> {selectedAlert.description}
                </p>
              )}
            </div>

            {selectedAlert.route && (
              <div className="text-xs text-slate-400 mb-4 bg-slate-800/40 p-2.5 rounded-lg flex items-center gap-2">
                <span>🚌</span>
                <span>
                  <strong>Applicable Route:</strong> {selectedAlert.route.displayName || selectedAlert.route.name}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-800">
              <span>Posted: {new Date(selectedAlert.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              <button
                onClick={() => setSelectedAlert(null)}
                className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded-lg transition cursor-pointer"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
