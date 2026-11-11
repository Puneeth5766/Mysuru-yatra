import React, { useState, useEffect } from 'react';

/**
 * OfflineBanner
 * Displays a clear, honest banner when the user device loses internet connectivity.
 * Notifies that live GPS positions and driver pings are suspended, while cached routes,
 * verified stops, and cached map tiles remain viewable. Reconnects automatically when back online.
 */
export default function OfflineBanner({ className = '' }) {
  const [isOnline, setIsOnline] = useState(() => typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [showRestoredNotice, setShowRestoredNotice] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowRestoredNotice(true);
      const timer = setTimeout(() => {
        setShowRestoredNotice(false);
      }, 4000);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setShowRestoredNotice(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline && !showRestoredNotice) {
    return null;
  }

  if (showRestoredNotice) {
    return (
      <div className={`w-full bg-gradient-to-r from-green-700 via-emerald-600 to-green-700 text-white px-4 py-2 text-xs font-bold shadow-md flex items-center justify-center gap-2 z-[9990] animate-fadeIn ${className}`}>
        <span>✅</span>
        <span>Back online. Live bus positions and transit connectivity restored.</span>
      </div>
    );
  }

  return (
    <div className={`w-full bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center justify-between gap-3 z-[9990] border-b border-orange-400 ${className}`}>
      <div className="flex items-center gap-2 max-w-4xl mx-auto">
        <span className="text-base animate-pulse">📡</span>
        <div>
          <strong className="font-extrabold text-white mr-1.5">You're offline.</strong>
          <span className="text-amber-100">Live bus positions are unavailable. Showing cached routes, stops, and map area.</span>
        </div>
      </div>
    </div>
  );
}
