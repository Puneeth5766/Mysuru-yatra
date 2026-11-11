import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';

/**
 * NetworkStatusBanner (WP9 Reliability & Offline Detection)
 * Monitors the browser's real-time connection state (online/offline).
 * Displays prominent bilingual warnings when offline and a confirmation toast when back online.
 */
export default function NetworkStatusBanner() {
  const { t, language } = useLanguage();
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [showRestoredToast, setShowRestoredToast] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowRestoredToast(true);
      const timer = setTimeout(() => {
        setShowRestoredToast(false);
      }, 4000);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setShowRestoredToast(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleManualCheck = () => {
    if (navigator.onLine) {
      setIsOnline(true);
      setShowRestoredToast(true);
      setTimeout(() => setShowRestoredToast(false), 3000);
    } else {
      setIsOnline(false);
    }
  };

  // Toast when restored
  if (showRestoredToast) {
    return (
      <aside
        role="status"
        aria-live="polite"
        className="fixed top-3 left-1/2 -translate-x-1/2 z-[9990] bg-emerald-950/95 border border-emerald-500/80 text-emerald-100 px-5 py-2.5 rounded-full shadow-2xl backdrop-blur-md flex items-center gap-3 animate-bounce transition-all duration-300"
      >
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
        <span className="text-xs sm:text-sm font-bold tracking-wide">
          {language === 'kn' ? 'ಸಂಪರ್ಕ ಪುನಃಸ್ಥಾಪಿಸಲಾಗಿದೆ! ಆನ್‌ಲೈನ್‌ಗೆ ಮರಳಿದೆ.' : 'Connection restored! Live transit tracking resumed.'}
        </span>
      </aside>
    );
  }

  // Persistent banner when offline
  if (!isOnline) {
    return (
      <aside
        role="alert"
        aria-live="assertive"
        className="fixed top-0 left-0 right-0 z-[9990] bg-gradient-to-r from-amber-950 via-orange-950 to-amber-950 border-b-2 border-orange-500 text-amber-100 px-4 py-2.5 shadow-2xl backdrop-blur-md transition-all duration-300"
      >
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-3 w-3 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
            </span>
            <div>
              <p className="text-xs sm:text-sm font-extrabold tracking-wide text-amber-200">
                {language === 'kn' ? "ನೀವು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿದ್ದೀರಿ. ಲೈವ್ ಬಸ್ ಸ್ಥಾನಗಳು ಲಭ್ಯವಿಲ್ಲ." : "You're offline. Live bus positions are unavailable."}
              </p>
              <p className="text-[11px] text-amber-300/80 hidden sm:block">
                {language === 'kn' ? "ಸಂಗ್ರಹಿಸಲಾದ ಮಾರ್ಗಗಳು, ನಿಲ್ದಾಣಗಳು ಮತ್ತು ನಕ್ಷೆಯನ್ನು ಪ್ರದರ್ಶಿಸಲಾಗುತ್ತಿದೆ." : "Showing cached routes, verified stops, and cached map area. Reconnecting automatically..."}
              </p>
            </div>
          </div>
          <button
            onClick={handleManualCheck}
            className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            {language === 'kn' ? 'ಮರುಪರಿಶೀಲಿಸಿ' : 'Check Connection'}
          </button>
        </div>
      </aside>
    );
  }

  return null;
}
