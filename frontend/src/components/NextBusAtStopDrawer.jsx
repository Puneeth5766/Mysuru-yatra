import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

export default function NextBusAtStopDrawer({ stop, onClose, passengerLocation = null }) {
  const { language, t, getStopName } = useLanguage();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isMinimized, setIsMinimized] = useState(false);

  const fetchNextBuses = async () => {
    if (!stop || !stop.id) return;
    try {
      const res = await fetch(`http://localhost:5000/api/public/stops/${stop.id}/next-buses`);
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
  }, [stop?.id]);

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
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
            {t('crowded')} ({availableSeats} {language === 'kn' ? 'ಆಸನಗಳು' : 'seats'})
          </span>
        );
      case 'medium':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
            {t('standing_only')} ({availableSeats} {language === 'kn' ? 'ಆಸನಗಳು' : 'seats'})
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            {t('seats_available')} ({availableSeats})
          </span>
        );
    }
  };

  return (
    <div
      className={`fixed bottom-0 left-0 right-0 sm:left-auto sm:right-6 sm:bottom-6 sm:max-w-md w-full bg-slate-900/95 border-t sm:border border-slate-750 sm:rounded-2xl shadow-2xl backdrop-blur-xl z-40 transition-all duration-300 flex flex-col ${
        isMinimized ? 'translate-y-[calc(100%-3.5rem)]' : 'translate-y-0 max-h-[85vh] sm:max-h-[38rem]'
      }`}
    >
      {/* Mobile drag handle / Header */}
      <div className="p-3.5 sm:p-4 bg-slate-850/90 border-b border-slate-750 sm:rounded-t-2xl flex items-center justify-between gap-3 cursor-pointer select-none">
        <div
          className="flex-1 min-w-0"
          onClick={() => setIsMinimized(!isMinimized)}
        >
          <div className="w-10 h-1 bg-slate-600 rounded-full mx-auto mb-2 sm:hidden"></div>
          <div className="flex items-center gap-2">
            <span className="text-xl">🚏</span>
            <div className="truncate">
              <h3 className="font-bold text-white text-sm sm:text-base truncate">
                {stopDisplayName}
              </h3>
              {secondaryName && secondaryName !== stopDisplayName && (
                <p className="text-xs text-slate-400 truncate">{secondaryName}</p>
              )}
            </div>
          </div>
          {stop.distanceMeters !== undefined && (
            <div className="text-[11px] text-amber-400 font-medium mt-1 flex items-center gap-1 pl-7">
              <span>📍 {stop.distanceMeters}m {t('meters_away')}</span>
              <span>•</span>
              <span>🚶 {stop.walkingMinutes} min {t('walking_time')}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setIsMinimized(!isMinimized)}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 text-xs transition cursor-pointer"
            title={isMinimized ? "Expand" : "Minimize"}
          >
            {isMinimized ? '▲' : '▼'}
          </button>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 text-base transition cursor-pointer"
            title={t('close')}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Drawer Content */}
      <div className="p-3 sm:p-4 overflow-y-auto space-y-3 flex-1 text-slate-200">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>{t('approaching_buses')}</span>
          </div>
          <button
            onClick={fetchNextBuses}
            className="text-amber-400 hover:text-amber-300 font-medium flex items-center gap-1 cursor-pointer"
          >
            ↻ {language === 'kn' ? 'ನವೀಕರಿಸಿ' : 'Refresh'}
          </button>
        </div>

        {loading && !data && (
          <div className="py-8 text-center text-slate-400 text-xs space-y-2">
            <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p>{language === 'kn' ? 'ಬಸ್ ಆಗಮನದ ಸಮಯ ಲೆಕ್ಕಹಾಕಲಾಗುತ್ತಿದೆ...' : 'Calculating live bus arrivals...'}</p>
          </div>
        )}

        {error && (
          <div className="p-3 bg-rose-950/40 border border-rose-800/60 rounded-xl text-rose-300 text-xs text-center">
            {error}
          </div>
        )}

        {!loading && data && data.nextBuses?.length === 0 && (
          <div className="p-6 bg-slate-800/40 border border-slate-750 rounded-xl text-center space-y-2">
            <span className="text-3xl block">🚌</span>
            <p className="text-xs text-slate-300 font-medium">
              {t('no_buses_approaching')}
            </p>
            <p className="text-[11px] text-slate-400">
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
                className="p-3.5 bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 rounded-xl transition duration-200 space-y-2.5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-amber-400 text-sm">
                        {bus.busNumber}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700 text-slate-300 font-medium">
                        {bus.routeName}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                      <span>{t('live_speed')}: <strong className="text-slate-200">{bus.liveSpeed || 0} km/h</strong></span>
                      <span>•</span>
                      <span>{bus.distanceKm || 0} km away</span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-base sm:text-lg font-black text-amber-400 font-mono">
                      {bus.etaMinutes !== null ? `${bus.etaMinutes} min` : 'Scheduled'}
                    </div>
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                      {language === 'kn' ? 'ಆಗಮನ' : 'Arrival'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-700/60">
                  <div className="flex items-center gap-1.5">
                    {getCrowdingBadge(bus.crowdingStatus, bus.availableSeats)}
                    <span className="text-[10px] px-1.5 py-0.5 bg-slate-700/50 rounded text-slate-300 border border-slate-650" title={bus.honestLabelling}>
                      {bus.engine === 'calibrated-adaptive' ? '⚡ Calibrated' : '⏱️ Demo ETA'}
                    </span>
                  </div>

                  <button
                    onClick={() => handleBookOnBus(bus)}
                    className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-slate-950 text-xs font-bold rounded-lg transition-colors shadow-xs flex items-center gap-1 cursor-pointer"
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
        <div className="pt-2 text-[10px] text-slate-400 border-t border-slate-800 leading-tight">
          <strong className="text-slate-300">Mysore Yatra ETA Engine:</strong> Delays come from stop halts, not slow driving. Calibrated adaptive engine derived from empirical depot trips.
        </div>
      </div>
    </div>
  );
}
