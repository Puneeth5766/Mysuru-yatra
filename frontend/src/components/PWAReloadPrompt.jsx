import React from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * PWAReloadPrompt
 * Displays a polite, visible update prompt when a new version of Mysuru Yatra is deployed,
 * allowing commuters or operators to refresh when ready rather than silently breaking an open session.
 */
export default function PWAReloadPrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker
  } = useRegisterSW({
    onRegistered(r) {
      if (r) {
        // Periodic check for new service worker every 60 minutes
        setInterval(() => {
          r.update().catch(() => {});
        }, 60 * 60 * 1000);
      }
    },
    onRegisterError(error) {
      console.warn('[PWA] Service worker registration failed:', error);
    }
  });

  if (!needRefresh) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[9999] max-w-sm w-[92%] sm:w-auto bg-white/98 backdrop-blur-md border-2 border-orange-400 text-slate-800 rounded-2xl shadow-2xl p-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white flex items-center justify-center text-xl shrink-0 shadow-sm">
          🔄
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <span>New Version Available</span>
          </h4>
          <p className="text-xs text-slate-600 mt-0.5 leading-snug">
            A new update of Mysuru Yatra is ready. Refresh now to apply the latest improvements.
          </p>
          <div className="flex items-center gap-2 mt-3">
            <button
              onClick={() => updateServiceWorker(true)}
              className="px-3.5 py-1.5 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-bold rounded-xl text-xs transition active:scale-95 shadow-sm cursor-pointer"
            >
              Refresh to Update
            </button>
            <button
              onClick={() => setNeedRefresh(false)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition cursor-pointer"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
