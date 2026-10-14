import React, { useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function AdminFleetTelemetry({ token }) {
  const [buses, setBuses] = useState([]);
  const [trips, setTrips] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  const authToken = token || localStorage.getItem('adminToken') || '';

  // Safe formatting helpers that never throw
  const formatTime = (timeVal) => {
    if (!timeVal) return '—';
    try {
      const d = new Date(timeVal);
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return '—';
    }
  };

  const formatRelativeTime = (dateVal) => {
    if (!dateVal) return 'Never';
    try {
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return 'Never';
      const diffSec = Math.floor((now - d.getTime()) / 1000);
      if (diffSec < 5) return 'Just now';
      if (diffSec < 60) return `${diffSec}s ago`;
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      return `${Math.floor(diffMin / 60)}h ago`;
    } catch {
      return 'Never';
    }
  };

  const formatDuration = (startStr, endStr) => {
    if (!startStr) return '0s';
    try {
      const start = new Date(startStr).getTime();
      if (isNaN(start)) return '0s';
      const end = endStr ? new Date(endStr).getTime() : now;
      if (isNaN(end)) return '0s';
      const sec = Math.max(0, Math.floor((end - start) / 1000));
      return `${Math.floor(sec / 60)}m ${sec % 60}s`;
    } catch {
      return '0s';
    }
  };

  // Initial Fetch: Buses & Trips
  const fetchData = useCallback(async () => {
    setLoading(true);
    setFetchError('');
    try {
      const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};

      const [busesRes, tripsRes] = await Promise.all([
        fetch(`${API_BASE}/api/buses`, { headers }),
        fetch(`${API_BASE}/api/admin/trips`, { headers })
      ]);

      if (busesRes.ok) {
        const busData = await busesRes.json();
        setBuses(Array.isArray(busData) ? busData : []);
      } else {
        console.warn('Failed to fetch buses status:', busesRes.status);
      }

      if (tripsRes.ok) {
        const tripData = await tripsRes.json();
        if (tripData && Array.isArray(tripData.trips)) {
          setTrips(tripData.trips);
        } else if (Array.isArray(tripData)) {
          setTrips(tripData);
        } else {
          setTrips([]);
        }
      } else {
        console.warn('Failed to fetch trips status:', tripsRes.status);
      }
    } catch (err) {
      console.error('Failed to load telemetry', err);
      setFetchError('Could not load telemetry from server. Ensure backend is running.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Clock ticker for updating "X seconds ago" counters
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(timer);
  }, []);

  // Real-Time Socket.IO Updates
  useEffect(() => {
    let socket;
    try {
      socket = io(API_BASE);

      // 1. Live Bus Location & Telemetry Updates
      socket.on('busLocationUpdate', (data) => {
        if (!data) return;
        setBuses((prev) => {
          if (!Array.isArray(prev)) return [];
          return prev.map((b) => {
            if (b && (b._id === data.busId || b.busNumber === data.busNumber)) {
              return {
                ...b,
                liveStatus: data.liveStatus || b.liveStatus || 'simulated',
                currentLocation: {
                  ...b.currentLocation,
                  latitude: data.latitude,
                  longitude: data.longitude,
                  speed: data.speed !== undefined ? data.speed : b.currentLocation?.speed,
                  bearing: data.bearing !== undefined ? data.bearing : b.currentLocation?.bearing,
                  source: data.source || 'simulated',
                  updatedAt: data.timestamp || new Date()
                }
              };
            }
            return b;
          });
        });
      });

      // 2. Bus Status Updates (live, signal-lost, simulated)
      socket.on('busStatusUpdate', (data) => {
        if (!data) return;
        setBuses((prev) => {
          if (!Array.isArray(prev)) return [];
          return prev.map((b) => {
            if (b && (b._id === data.busId || b.busNumber === data.busNumber)) {
              return {
                ...b,
                liveStatus: data.liveStatus
              };
            }
            return b;
          });
        });
      });

      // 3. Trip Lifecycle Updates (started, ended, auto-ended)
      socket.on('tripUpdate', (data) => {
        if (!data || !data.trip) return;
        setTrips((prev) => {
          if (!Array.isArray(prev)) return [data.trip];
          const existingIdx = prev.findIndex((t) => t && t._id === data.trip._id);
          if (existingIdx !== -1) {
            const updated = [...prev];
            updated[existingIdx] = {
              ...updated[existingIdx],
              ...data.trip,
              durationFormatted: data.trip.durationSeconds !== undefined
                ? `${Math.floor(data.trip.durationSeconds / 60)}m ${data.trip.durationSeconds % 60}s`
                : updated[existingIdx]?.durationFormatted
            };
            return updated;
          } else {
            return [data.trip, ...prev];
          }
        });
      });
    } catch (e) {
      console.warn('Socket connection error in AdminFleetTelemetry:', e);
    }

    return () => {
      if (socket) socket.disconnect();
    };
  }, []);

  const getStatusBadge = (liveStatus, busObj) => {
    const isReplay = busObj?.source === 'replay' || busObj?.currentLocation?.source === 'replay' || busObj?.busNumber?.includes('REPLAY');
    if (isReplay) {
      const isAssumed = busObj?.legType === 'assumed-return' || busObj?.isAssumed;
      return (
        <span className="inline-flex items-center gap-1.5 font-bold text-xs text-orange-900 bg-orange-100 border border-orange-300 px-2.5 py-1 rounded-full shadow-xs">
          <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse"></span>
          {isAssumed ? 'Recorded Replay (Return Assumed)' : 'Recorded Replay (1 Sep 2026)'}
        </span>
      );
    }
    if (liveStatus === 'live') {
      return (
        <span className="inline-flex items-center gap-1.5 font-bold text-xs text-green-800 bg-green-100 border border-green-300 px-2.5 py-1 rounded-full shadow-xs">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-ping"></span>
          Live (Driver Phone)
        </span>
      );
    }
    if (liveStatus === 'signal-lost') {
      return (
        <span className="inline-flex items-center gap-1.5 font-bold text-xs text-yellow-800 bg-yellow-100 border border-yellow-300 px-2.5 py-1 rounded-full shadow-xs">
          <span className="w-2 h-2 rounded-full bg-yellow-500"></span>
          Signal Lost
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 font-semibold text-xs text-gray-700 bg-gray-100 border border-gray-300 px-2.5 py-1 rounded-full">
        <span className="w-2 h-2 rounded-full bg-blue-400"></span>
        Simulated
      </span>
    );
  };

  return (
    <div className="w-full space-y-8">
      {/* SECTION 1: FLEET LIVE STATUS */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 pb-4 mb-6">
          <div>
            <h3 className="text-xl font-bold text-gray-900">Fleet Live Telemetry Matrix</h3>
            <p className="text-xs text-gray-500 mt-0.5">Real-time status updates stream directly over Socket.IO</p>
          </div>
          <button
            onClick={fetchData}
            className="text-xs font-semibold text-gray-600 hover:text-orange-600 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
          >
            ↻ Refresh View
          </button>
        </div>

        {fetchError && (
          <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-xs font-medium mb-4 flex items-center justify-between">
            <span>⚠️ {fetchError}</span>
            <button onClick={fetchData} className="underline font-bold ml-2 cursor-pointer">Retry</button>
          </div>
        )}

        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase">
              <tr>
                <th className="p-4 font-semibold">Vehicle</th>
                <th className="p-4 font-semibold">Assigned Route</th>
                <th className="p-4 font-semibold">Operating Mode</th>
                <th className="p-4 font-semibold">Current Speed</th>
                <th className="p-4 font-semibold">Last Ping / Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {Array.isArray(buses) && buses.filter(Boolean).map((b) => (
                <tr key={b._id || b.busNumber} className="hover:bg-gray-50 transition-colors">
                  <td className="p-4 font-bold text-gray-900 flex items-center gap-2">
                    <span>🚍</span> {b.busNumber}
                  </td>
                  <td className="p-4 font-medium text-orange-600">
                    {b.assignedRoute?.name || 'Unassigned'}
                  </td>
                  <td className="p-4">{getStatusBadge(b.liveStatus, b)}</td>
                  <td className="p-4 font-mono font-bold text-gray-900">
                    {b.currentLocation?.speed !== undefined && b.currentLocation?.speed !== null
                      ? `${b.currentLocation.speed} km/h`
                      : '—'}
                  </td>
                  <td className="p-4 text-xs font-medium text-gray-600">
                    {formatRelativeTime(b.currentLocation?.updatedAt)}
                  </td>
                </tr>
              ))}
              {(!buses || buses.length === 0) && !loading && (
                <tr>
                  <td colSpan="5" className="p-6 text-center text-gray-400 italic">
                    No vehicles found in fleet.
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan="5" className="p-6 text-center text-gray-400">
                    Loading fleet status...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 2: DRIVER-PHONE TRIPS LOG */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
        <div className="border-b border-gray-100 pb-4 mb-6">
          <h3 className="text-xl font-bold text-gray-900">Driver Phone Trips Telemetry</h3>
          <p className="text-xs text-gray-500 mt-0.5">Audit log of driver sessions, ping ingestion volume, and trip completion modes</p>
        </div>

        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase">
              <tr>
                <th className="p-4 font-semibold">Vehicle</th>
                <th className="p-4 font-semibold">Route</th>
                <th className="p-4 font-semibold">Start Time</th>
                <th className="p-4 font-semibold">End Time</th>
                <th className="p-4 font-semibold">Duration</th>
                <th className="p-4 font-semibold">Ping Count</th>
                <th className="p-4 font-semibold text-right">Trip Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {Array.isArray(trips) && trips.filter(Boolean).map((t, idx) => (
                <tr key={t._id || idx} className="hover:bg-gray-50 transition-colors">
                  <td className="p-4 font-bold text-gray-900">
                    {t.bus?.busNumber || (typeof t.bus === 'string' ? t.bus : 'Unknown')}
                  </td>
                  <td className="p-4 text-xs font-semibold text-gray-600">
                    {t.route?.name || (typeof t.route === 'string' ? t.route : '—')}
                  </td>
                  <td className="p-4 text-xs text-gray-600 font-medium">
                    {formatTime(t.startTime)}
                  </td>
                  <td className="p-4 text-xs text-gray-600 font-medium">
                    {t.endTime
                      ? formatTime(t.endTime)
                      : <span className="text-green-600 font-bold">In Progress</span>}
                  </td>
                  <td className="p-4 font-mono text-xs font-bold text-gray-800">
                    {t.durationFormatted || formatDuration(t.startTime, t.endTime)}
                  </td>
                  <td className="p-4">
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-bold bg-gray-100 text-gray-800 px-2 py-0.5 rounded">
                      📡 {t.pingCount || 0}
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    {t.status === 'active' && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-green-800 bg-green-100 border border-green-300 px-2.5 py-1 rounded-full">
                        <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-ping"></span>
                        Active Trip
                      </span>
                    )}
                    {t.status === 'ended' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-gray-700 bg-gray-100 border border-gray-300 px-2.5 py-1 rounded-full">
                        Ended by Driver
                      </span>
                    )}
                    {t.status === 'auto-ended' && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-full">
                        ⚠️ Auto-Ended (5m Inactive)
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {(!trips || trips.length === 0) && !loading && (
                <tr>
                  <td colSpan="7" className="p-6 text-center text-gray-400 italic">
                    No driver trips recorded yet.
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan="7" className="p-6 text-center text-gray-400">
                    Loading trip records...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
