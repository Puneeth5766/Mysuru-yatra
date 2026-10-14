import React, { useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function AdminReplayPanel({ token }) {
  const [status, setStatus] = useState({
    isRunning: false,
    speedMultiplier: 1,
    compressHalts: true,
    maxHaltDurationSec: 15,
    enableReturnLeg: true,
    activeLeg: 'outbound',
    currentPingIndex: 0,
    totalPings: 429,
    currentLocation: null,
    tripDate: '2026-09-01'
  });

  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/replay/status`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStatus(prev => ({ ...prev, ...data }));
      }
    } catch (err) {
      console.warn('Failed to fetch replay status:', err);
    }
  }, [token]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  // Listen to socket busLocationUpdate for real-time progress
  useEffect(() => {
    let socket;
    try {
      socket = io(API_BASE);
      socket.on('busLocationUpdate', (data) => {
        if (data && data.source === 'replay') {
          setStatus(prev => ({
            ...prev,
            isRunning: true,
            activeLeg: data.legType || (data.isAssumed ? 'assumed-return' : 'outbound'),
            currentLocation: {
              latitude: data.latitude,
              longitude: data.longitude,
              speed: data.speed,
              bearing: data.bearing
            }
          }));
        }
      });
    } catch (err) {
      console.warn('Socket error in replay panel:', err);
    }
    return () => {
      if (socket) socket.disconnect();
    };
  }, []);

  const handleStart = async () => {
    setLoading(true);
    setActionMessage('');
    setErrorMessage('');
    try {
      const res = await fetch(`${API_BASE}/api/admin/replay/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to start replay');
      setStatus(prev => ({ ...prev, ...data.status, isRunning: true }));
      setActionMessage('Replay started successfully.');
    } catch (err) {
      setErrorMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleStop = async () => {
    setLoading(true);
    setActionMessage('');
    setErrorMessage('');
    try {
      const res = await fetch(`${API_BASE}/api/admin/replay/stop`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to stop replay');
      setStatus(prev => ({ ...prev, ...data.status, isRunning: false }));
      setActionMessage('Replay stopped.');
    } catch (err) {
      setErrorMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRestart = async () => {
    setLoading(true);
    setActionMessage('');
    setErrorMessage('');
    try {
      const res = await fetch(`${API_BASE}/api/admin/replay/restart`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to restart replay');
      setStatus(prev => ({ ...prev, ...data.status }));
      setActionMessage('Replay rewound to starting point.');
    } catch (err) {
      setErrorMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  const updateSettings = async (newSettings) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/replay/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(newSettings)
      });
      const data = await res.json();
      if (res.ok && data.status) {
        setStatus(prev => ({ ...prev, ...data.status }));
      }
    } catch (err) {
      console.warn('Failed to update replay settings:', err);
    }
  };

  const progressPercent = status.totalPings > 0
    ? Math.min(100, Math.round((status.currentPingIndex / status.totalPings) * 100))
    : 0;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-gray-100 pb-4 mb-6 gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xl font-bold text-gray-900">Recorded Trip Replay Console</h3>
            <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
              Route 1851
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Replays the cleaned empirical GPS trip (1 Sep 2026). Zero writes to research logs.
          </p>
        </div>

        {/* Live Status Badge */}
        <div>
          {status.isRunning ? (
            <span className="inline-flex items-center gap-2 font-bold text-xs text-green-800 bg-green-100 border border-green-300 px-3 py-1.5 rounded-full shadow-xs">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-ping"></span>
              Broadcasting Live (Replay)
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 font-bold text-xs text-gray-700 bg-gray-100 border border-gray-300 px-3 py-1.5 rounded-full">
              <span className="w-2 h-2 rounded-full bg-gray-400"></span>
              Replay Inactive
            </span>
          )}
        </div>
      </div>

      {actionMessage && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-xs font-semibold p-3 rounded-lg mb-4">
          ✓ {actionMessage}
        </div>
      )}
      {errorMessage && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-lg mb-4">
          ⚠️ {errorMessage}
        </div>
      )}

      {/* Progress & State Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Operating Leg</div>
          <div className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
            {status.activeLeg === 'assumed-return' ? (
              <span className="text-amber-700">🔄 Return Leg (Assumed)</span>
            ) : status.activeLeg === 'paused' ? (
              <span className="text-gray-600">⏸️ Paused at Terminus</span>
            ) : (
              <span className="text-orange-600">➡️ Outbound (Recorded Trip)</span>
            )}
          </div>
          <div className="text-[11px] text-gray-500 mt-1">
            {status.activeLeg === 'assumed-return'
              ? 'Direction is an assumption (only outbound recorded).'
              : 'Empirical pings recorded on 2026-09-01.'}
          </div>
        </div>

        <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Progress Along Route</div>
          <div className="text-sm font-bold text-gray-900">
            {status.activeLeg === 'assumed-return'
              ? 'Retracing Route in Reverse'
              : `Ping ${status.currentPingIndex} of ${status.totalPings} (${progressPercent}%)`}
          </div>
          <div className="w-full bg-gray-200 h-2 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${status.activeLeg === 'assumed-return' ? 'bg-amber-500' : 'bg-orange-600'}`}
              style={{ width: `${progressPercent}%` }}
            ></div>
          </div>
        </div>

        <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Instantaneous Speed</div>
          <div className="text-2xl font-mono font-black text-gray-900">
            {status.currentLocation?.speed !== undefined ? `${status.currentLocation.speed} km/h` : '0.0 km/h'}
          </div>
          <div className="text-[11px] text-gray-500 mt-1">
            Heading: {status.currentLocation?.bearing !== undefined ? `${status.currentLocation.bearing}°` : '—'}
          </div>
        </div>
      </div>

      {/* Settings Grid */}
      <div className="border border-gray-200 rounded-xl p-5 mb-6 bg-white space-y-5">
        <div>
          <label className="block text-xs font-bold uppercase text-gray-700 tracking-wider mb-2">
            Speed Multiplier
          </label>
          <div className="flex gap-2">
            {[1, 2, 5, 10].map(mult => (
              <button
                key={mult}
                type="button"
                onClick={() => updateSettings({ speedMultiplier: mult })}
                className={`flex-1 min-h-[44px] font-bold text-sm rounded-lg border transition-all cursor-pointer ${
                  status.speedMultiplier === mult
                    ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
                    : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-100'
                }`}
              >
                {mult}x
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
          <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors cursor-pointer">
            <input
              type="checkbox"
              checked={status.compressHalts}
              onChange={(e) => updateSettings({ compressHalts: e.target.checked })}
              className="mt-1 w-4 h-4 text-orange-600 rounded border-gray-300 focus:ring-orange-500"
            />
            <div>
              <span className="text-xs font-bold text-gray-900 block">Compress Long Halts</span>
              <span className="text-[11px] text-gray-500 leading-snug block">
                Caps stationary intervals at 15s to keep demos moving smoothly.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors cursor-pointer">
            <input
              type="checkbox"
              checked={status.enableReturnLeg}
              onChange={(e) => updateSettings({ enableReturnLeg: e.target.checked })}
              className="mt-1 w-4 h-4 text-orange-600 rounded border-gray-300 focus:ring-orange-500"
            />
            <div>
              <span className="text-xs font-bold text-gray-900 block">Enable Assumed Return Leg</span>
              <span className="text-[11px] text-amber-700 font-medium leading-snug block">
                Note: Return path is an assumption because only outbound direction was recorded.
              </span>
            </div>
          </label>
        </div>
      </div>

      {/* Control Buttons */}
      <div className="flex flex-wrap gap-3">
        {!status.isRunning ? (
          <button
            onClick={handleStart}
            disabled={loading}
            className="flex-1 min-h-[48px] bg-green-600 hover:bg-green-700 text-white font-bold px-6 py-3 rounded-xl transition-colors cursor-pointer shadow-sm flex items-center justify-center gap-2"
          >
            ▶ Start Replay
          </button>
        ) : (
          <button
            onClick={handleStop}
            disabled={loading}
            className="flex-1 min-h-[48px] bg-red-600 hover:bg-red-700 text-white font-bold px-6 py-3 rounded-xl transition-colors cursor-pointer shadow-sm flex items-center justify-center gap-2"
          >
            ⏹ Stop Replay
          </button>
        )}

        <button
          onClick={handleRestart}
          disabled={loading}
          className="min-h-[48px] bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold px-6 py-3 rounded-xl border border-gray-300 transition-colors cursor-pointer flex items-center justify-center gap-2"
        >
          🔄 Restart from Beginning
        </button>
      </div>
    </div>
  );
}
