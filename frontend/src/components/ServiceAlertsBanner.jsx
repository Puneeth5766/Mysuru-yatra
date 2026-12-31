import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { API_BASE } from '../config/api';

export default function ServiceAlertsBanner({ routeId = null, onOpenModal }) {
  const { language, t } = useLanguage();
  const [alerts, setAlerts] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isDismissed, setIsDismissed] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState(null);

  const fetchAlerts = async () => {
    try {
      const url = routeId
        ? `${API_BASE}/api/public/alerts?routeId=${routeId}`
        : `${API_BASE}/api/public/alerts`;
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
          bg: 'bg-rose-50/95 border-rose-300 text-rose-950 shadow-md',
          badge: 'bg-rose-600 text-white',
          titleColor: 'text-rose-950',
          descColor: 'text-rose-900',
          icon: '🚨'
        };
      case 'warning':
        return {
          bg: 'bg-amber-50/95 border-amber-300 text-amber-950 shadow-md',
          badge: 'bg-amber-500 text-slate-950 font-black',
          titleColor: 'text-amber-950',
          descColor: 'text-amber-900',
          icon: '⚠️'
        };
      default:
        return {
          bg: 'bg-sky-50/95 border-sky-300 text-sky-950 shadow-md',
          badge: 'bg-sky-600 text-white',
          titleColor: 'text-sky-950',
          descColor: 'text-sky-900',
          icon: 'ℹ️'
        };
    }
  };

  const style = getSeverityStyle(currentAlert.severity);
  const displayTitle = (language === 'kn' && currentAlert.titleKn) ? currentAlert.titleKn : currentAlert.title;
  const displayDesc = (language === 'kn' && currentAlert.descriptionKn) ? currentAlert.descriptionKn : currentAlert.description;

  return (
    <>
      <div className={`mx-3 sm:mx-6 my-2 p-2.5 sm:p-3 rounded-xl border backdrop-blur-md shadow-md transition-all duration-300 flex items-center justify-between gap-3 text-xs sm:text-sm z-30 ${style.bg}`}>
        <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
          <span className="text-base sm:text-lg shrink-0">{style.icon}</span>
          <span className={`px-2 py-0.5 rounded text-[10px] font-black tracking-wide uppercase shrink-0 ${style.badge}`}>
            {currentAlert.severity}
          </span>
          <div className="truncate flex-1">
            <span className={`font-bold mr-1.5 ${style.titleColor}`}>{displayTitle}:</span>
            <span className={`${style.descColor} font-medium`}>{displayDesc}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setSelectedAlert(currentAlert)}
            className="px-2.5 py-1 bg-white/90 hover:bg-white text-gray-800 border border-gray-200/80 rounded text-xs font-bold transition cursor-pointer shadow-2xs"
          >
            {t('view_details')}
          </button>
          {alerts.length > 1 && (
            <span className="text-[10px] opacity-70 px-1 hidden sm:inline font-mono">
              {currentIndex + 1}/{alerts.length}
            </span>
          )}
          <button
            onClick={() => setIsDismissed(true)}
            className="p-1 hover:bg-black/5 rounded text-gray-500 hover:text-gray-800 transition cursor-pointer"
            title="Dismiss"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Alert Details Modal */}
      {selectedAlert && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 max-w-md w-full rounded-2xl p-5 shadow-2xl relative text-gray-800 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4 border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{getSeverityStyle(selectedAlert.severity).icon}</span>
                <div>
                  <h3 className="font-bold text-lg text-gray-900">
                    {(language === 'kn' && selectedAlert.titleKn) ? selectedAlert.titleKn : selectedAlert.title}
                  </h3>
                  <span className="text-xs text-gray-500 uppercase tracking-wider font-semibold">
                    {selectedAlert.category.replace('_', ' ')} • {t('service_alerts')}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedAlert(null)}
                className="text-gray-400 hover:text-gray-700 p-1 rounded-lg text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="bg-amber-50/50 p-4 rounded-xl border border-amber-200 text-sm leading-relaxed mb-4">
              <p className="text-gray-800">
                {(language === 'kn' && selectedAlert.descriptionKn) ? selectedAlert.descriptionKn : selectedAlert.description}
              </p>
              {language === 'kn' && selectedAlert.description && (
                <p className="text-xs text-gray-500 mt-2 pt-2 border-t border-amber-200">
                  <strong className="text-gray-600">English:</strong> {selectedAlert.description}
                </p>
              )}
            </div>

            {selectedAlert.route && (
              <div className="text-xs text-gray-600 mb-4 bg-gray-50 p-2.5 rounded-lg border border-gray-200 flex items-center gap-2">
                <span>🚌</span>
                <span>
                  <strong>Applicable Route:</strong> {selectedAlert.route.displayName || selectedAlert.route.name}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-gray-500 pt-2 border-t border-gray-100">
              <span>Posted: {new Date(selectedAlert.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              <button
                onClick={() => setSelectedAlert(null)}
                className="px-4 py-1.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-lg transition cursor-pointer shadow-xs"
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
