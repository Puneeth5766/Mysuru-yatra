import React from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * OfflineFallback
 * Displayed when a user navigates to an uncached route or resource while disconnected from the internet.
 * Directs them back to the cached interactive map and verified stops.
 */
export default function OfflineFallback({
  title = "You're Offline",
  message = "This page hasn't been cached yet. You can still view the cached Mysuru transit map and verified bus stops while offline."
}) {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white border border-gray-200 rounded-3xl shadow-xl p-6 text-center space-y-4">
        <div className="w-16 h-16 bg-amber-100 text-amber-700 rounded-2xl mx-auto flex items-center justify-center text-3xl shadow-inner animate-pulse">
          📡
        </div>

        <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
          {title}
        </h2>

        <p className="text-xs text-slate-600 leading-relaxed">
          {message}
        </p>

        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 text-left text-[11px] text-amber-900 space-y-1 font-medium">
          <div className="font-bold flex items-center gap-1.5 text-orange-900">
            <span>ℹ️</span>
            <span>What works offline:</span>
          </div>
          <div>• Cached Mysuru street map tiles and landmark locations</div>
          <div>• Verified bus stop catalog and corridor route paths</div>
          <div>• Driver offline buffer (queued pings auto-sync upon reconnection)</div>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-2">
          <button
            onClick={() => window.location.reload()}
            className="flex-1 py-2.5 px-4 bg-gray-100 hover:bg-gray-200 text-slate-700 font-bold rounded-xl text-xs transition cursor-pointer"
          >
            🔄 Try Again
          </button>
          <button
            onClick={() => navigate('/')}
            className="flex-1 py-2.5 px-4 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold rounded-xl text-xs transition shadow-sm cursor-pointer"
          >
            🗺️ Back to Map
          </button>
        </div>
      </div>
    </div>
  );
}
