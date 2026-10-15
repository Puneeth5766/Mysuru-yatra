import React, { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

/**
 * NetworkErrorState (WP9 Security & Reliability)
 * Clear, user-friendly error screen when server communication or network requests fail.
 * Provides clear bilingual guidance, retry actions, and collapsible diagnostics.
 */
export default function NetworkErrorState({
  title,
  message,
  onRetry,
  isRetrying = false,
  compact = false,
  endpoint = '',
  statusCode = null,
  errorDetails = null
}) {
  const { t, language } = useLanguage();
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const displayTitle = title || t('server_error_title', 'Transit Server Connection Interrupted');
  const displayMessage = message || t(
    'server_error_desc',
    'Unable to reach the Mysuru transit dispatch server. Real-time GPS pings and live bookings require an active server connection.'
  );

  if (compact) {
    return (
      <div className="bg-red-950/40 border border-red-500/50 rounded-xl p-3.5 text-red-200 shadow-md backdrop-blur-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">⚠️</span>
            <div>
              <h4 className="text-xs font-bold text-red-300">{displayTitle}</h4>
              <p className="text-[11px] text-red-300/80 mt-0.5">{displayMessage}</p>
            </div>
          </div>
          {onRetry && (
            <button
              onClick={onRetry}
              disabled={isRetrying}
              className="px-2.5 py-1 bg-red-600/80 hover:bg-red-500 text-white rounded text-xs font-bold shrink-0 transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
            >
              {isRetrying && <span className="animate-spin text-[10px]">⟳</span>}
              <span>{isRetrying ? t('reconnecting', 'Reconnecting...') : t('retry_connection', 'Retry')}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-slate-900 border-2 border-red-500/40 rounded-2xl p-6 sm:p-8 max-w-xl mx-auto my-6 text-slate-200 shadow-2xl relative overflow-hidden">
      {/* Decorative top amber border */}
      <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-red-500 via-amber-500 to-red-500"></div>

      <div className="text-center mb-6">
        <div className="w-16 h-16 rounded-2xl bg-red-500/20 border border-red-500/40 text-red-400 mx-auto flex items-center justify-center text-3xl mb-4 shadow-inner">
          📡
        </div>
        <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-wide">
          {displayTitle}
        </h3>
        <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed max-w-md mx-auto">
          {displayMessage}
        </p>
      </div>

      {/* Troubleshooting guide */}
      <div className="bg-slate-950/60 rounded-xl p-4 border border-slate-800 text-xs mb-6">
        <h5 className="font-bold text-amber-400 mb-2 flex items-center gap-1.5">
          <span>🛠️</span>
          <span>{t('troubleshoot_title', 'Troubleshooting Steps:')}</span>
        </h5>
        <ul className="space-y-1.5 text-slate-400 text-[11.5px] list-disc list-inside">
          <li>{t('troubleshoot_step_1', 'Ensure mobile data or Wi-Fi is connected on your device.')}</li>
          <li>{t('troubleshoot_step_2', 'Ensure the backend Node.js server is running on port 5000.')}</li>
          <li>{t('troubleshoot_step_3', 'Cached routes and local stop directories remain available.')}</li>
        </ul>
      </div>

      {/* Action buttons */}
      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        {onRetry && (
          <button
            onClick={onRetry}
            disabled={isRetrying}
            className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-extrabold rounded-xl shadow-lg transition-all transform active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
          >
            {isRetrying ? (
              <>
                <span className="animate-spin text-sm">⟳</span>
                <span>{t('reconnecting', 'Reconnecting...')}</span>
              </>
            ) : (
              <>
                <span>🔄</span>
                <span>{t('retry_connection', 'Retry Connection')}</span>
              </>
            )}
          </button>
        )}

        <button
          onClick={() => setShowDiagnostics(!showDiagnostics)}
          className="text-xs font-semibold text-slate-400 hover:text-slate-200 px-3 py-2 transition-colors cursor-pointer"
        >
          {showDiagnostics ? 'Hide Technical Details' : 'Show Technical Details'}
        </button>
      </div>

      {/* Technical Diagnostics Drawer */}
      {showDiagnostics && (
        <div className="mt-5 pt-4 border-t border-slate-800 text-left">
          <div className="bg-slate-950 p-3 rounded-lg font-mono text-[11px] text-slate-400 space-y-1 overflow-x-auto">
            {endpoint && <div><span className="text-slate-500">Endpoint:</span> {endpoint}</div>}
            {statusCode && <div><span className="text-slate-500">HTTP Status:</span> {statusCode}</div>}
            <div><span className="text-slate-500">Timestamp:</span> {new Date().toISOString()}</div>
            <div><span className="text-slate-500">Browser Online:</span> {String(navigator.onLine)}</div>
            {errorDetails && (
              <div className="mt-2 text-red-400 border-t border-slate-800 pt-1">
                {String(errorDetails)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
