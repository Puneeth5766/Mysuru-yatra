import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function NextBusAtStopDrawer({ stop, onClose, passengerLocation = null }) {
  const { language, t, getStopName } = useLanguage();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isMinimized, setIsMinimized] = useState(false);

  const stopTargetId = stop?.id || stop?._id || stop?.name;

  const fetchNextBuses = async () => {
    if (!stopTargetId) return;
    try {
      const res = await fetch(`${API_BASE}/api/public/stops/${encodeURIComponent(stopTargetId)}/next-buses`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
        setError(null);
      } else {
        setError('Could not retrieve approaching buses for this stop.');
      }
    } catch (err) {
      console.error('Error fetching next buses:', err);
      setError('Network error connecting to transit telemetry service.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchNextBuses();
    const interval = setInterval(fetchNextBuses, 10000);
    return () => clearInterval(interval);
  }, [stopTargetId]);

  if (!stop) return null;

  const stopDisplayName = getStopName(stop);
  const secondaryName = language === 'kn' ? stop.name : (stop.nameKannada || '');

  const handleBookOnBus = (bus) => {
    const routeId = bus.routeId || (data?.route?.id);
    navigate(`/book?routeId=${routeId}&busId=${bus.busId}&boardingStop=${encodeURIComponent(stop.name)}`);
  };

  // Helper for crowding badge
  const getCrowdingBadge = (status, availableSeats) => {
    switch (status) {
      case 'high':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
            {t('crowded')} ({availableSeats} {language === 'kn' ? 'ಆಸನಗಳು' : 'seats'})
          </span>
        );
      case 'medium':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
            {t('standing_only')} ({availableSeats} {language === 'kn' ? 'ಆಸನಗಳು' : 'seats'})
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            {t('seats_available')} ({availableSeats})
          </span>
        );
    }
  };

  return (
    <div
      className={`fixed left-0 right-0 z-30 transition-all duration-300 flex flex-col bg-white/98 shadow-2xl backdrop-blur-xl border-t border-x sm:border border-orange-200/90 rounded-t-2xl sm:rounded-2xl bottom-[calc(3.6rem+max(env(safe-area-inset-bottom,0px),6px))] sm:bottom-6 sm:left-auto sm:right-6 sm:max-w-md w-full ${
        isMinimized ? 'translate-y-[calc(100%-3.25rem)]' : 'translate-y-0 max-h-[70vh] sm:max-h-[38rem]'
      }`}
    >
      {/* Mobile drag handle / Header */}
      <div className="p-3.5 sm:p-4 bg-amber-50/60 border-b border-orange-200 sm:rounded-t-2xl flex items-center justify-between gap-3 cursor-pointer select-none relative jali-pattern">
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold sm:rounded-t-2xl"></div>
        <div
          className="flex-1 min-w-0 relative z-10"
          onClick={() => setIsMinimized(!isMinimized)}
        >
          <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-2 sm:hidden"></div>
          <div className="flex items-center gap-2">
            <span className="text-xl">🚏</span>
            <div className="truncate">
              <h3 className="font-bold text-gray-900 text-sm sm:text-base truncate">
                {stopDisplayName}
              </h3>
              {secondaryName && secondaryName !== stopDisplayName && (
                <p className="text-xs text-gray-500 truncate">{secondaryName}</p>
              )}
            </div>
          </div>
          {stop.distanceMeters !== undefined && (
            <div className="text-[11px] text-orange-700 font-semibold mt-1 flex items-center gap-1 pl-7">
              <span>📍 {stop.distanceMeters}m {t('meters_away')}</span>
              <span>•</span>
              <span>🚶 {stop.walkingMinutes} min {t('walking_time')}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative z-10">
          <button
            onClick={() => setIsMinimized(!isMinimized)}
            className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 text-xs transition cursor-pointer"
            title={isMinimized ? "Expand" : "Minimize"}
          >
            {isMinimized ? '▲' : '▼'}
          </button>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 text-base transition cursor-pointer"
            title={t('close')}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Drawer Content */}
      <div className="p-3 sm:p-4 overflow-y-auto space-y-3 flex-1 text-gray-800 bg-gray-50/50">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>{t('approaching_buses')}</span>
          </div>
          <button
            onClick={fetchNextBuses}
            className="text-orange-600 hover:text-orange-700 font-semibold flex items-center gap-1 cursor-pointer"
          >
            ↻ {language === 'kn' ? 'ನವೀಕರಿಸಿ' : 'Refresh'}
          </button>
        </div>

        {loading && !data && (
          <div className="py-8 text-center text-gray-500 text-xs space-y-2">
            <div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p>{language === 'kn' ? 'ಬಸ್ ಆಗಮನದ ಸಮಯ ಲೆಕ್ಕಹಾಕಲಾಗುತ್ತಿದೆ...' : 'Calculating live bus arrivals...'}</p>
          </div>
        )}

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs text-center font-medium">
            {error}
          </div>
        )}

        {!loading && data && data.nextBuses?.length === 0 && (
          <div className="p-6 bg-white border border-gray-200 rounded-xl text-center space-y-2 shadow-2xs">
            <span className="text-3xl block">🚌</span>
            <p className="text-xs text-gray-800 font-bold">
              {t('no_buses_approaching')}
            </p>
            <p className="text-[11px] text-gray-500">
              {language === 'kn'
                ? 'ಮುಂದಿನ ವೇಳಾಪಟ್ಟಿಯ ಪ್ರಕಾರ ಈ ಮಾರ್ಗದಲ್ಲಿ ಬಸ್‌ಗಳು ಸಂಚರಿಸಲಿವೆ.'
                : 'Buses will depart shortly per corridor operational timetable.'}
            </p>
          </div>
        )}

        {!loading && data && data.nextBuses?.length > 0 && (
          <div className="space-y-2.5">
            {data.nextBuses.map((bus, idx) => (
              <div
                key={idx}
                className="p-3.5 bg-white hover:bg-amber-50/40 border border-gray-200 hover:border-orange-200 rounded-xl transition duration-200 space-y-2.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-gray-900 text-sm">
                        {bus.busNumber}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-orange-50 text-orange-800 border border-orange-200 font-semibold">
                        {bus.routeName}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-2">
                      <span>{t('live_speed')}: <strong className="text-gray-800">{bus.liveSpeed || 0} km/h</strong></span>
                      <span>•</span>
                      <span>{bus.distanceKm || 0} km away</span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-base sm:text-lg font-black text-orange-600 font-mono">
                      {bus.etaMinutes !== null ? `${bus.etaMinutes} min` : 'Scheduled'}
                    </div>
                    <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">
                      {language === 'kn' ? 'ಆಗಮನ' : 'Arrival'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100">
                  <div className="flex items-center gap-1.5">
                    {getCrowdingBadge(bus.crowdingStatus, bus.availableSeats)}
                    <span className="text-[10px] px-1.5 py-0.5 bg-gray-100 rounded text-gray-600 border border-gray-200" title={bus.honestLabelling}>
                      {bus.engine === 'calibrated-adaptive' ? '⚡ Calibrated' : '⏱️ Demo ETA'}
                    </span>
                  </div>

                  <button
                    onClick={() => handleBookOnBus(bus)}
                    className="px-3 py-1 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold rounded-lg transition-colors shadow-xs flex items-center gap-1 cursor-pointer"
                  >
                    <span>🎟️</span>
                    <span>{t('book_on_this_bus')}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Honest Engine Footnote for Research Transparency */}
        <div className="pt-2 text-[10px] text-gray-500 border-t border-gray-200 leading-tight">
          <strong className="text-gray-700">Mysore Yatra ETA Engine:</strong> Delays come from stop halts, not slow driving. Calibrated adaptive engine derived from empirical depot trips.
        </div>
      </div>
    </div>
  );
}
