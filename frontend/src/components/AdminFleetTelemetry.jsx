import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function AdminFleetTelemetry({ token }) {
  const [buses, setBuses] = useState([]);
  const [trips, setTrips] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(true);

  // Initial Fetch: Buses & Trips
  const fetchData = async () => {
    try {
      const [busesRes, tripsRes] = await Promise.all([
        fetch(`${API_BASE}/api/buses`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/api/admin/trips`, { headers: { Authorization: `Bearer ${token}` } })
      ]);

      if (busesRes.ok) {
        const busData = await busesRes.json();
        setBuses(busData);
      }

      if (tripsRes.ok) {
        const tripData = await tripsRes.json();
        setTrips(tripData.trips || []);
      }
    } catch (err) {
      console.error('Failed to load telemetry', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [token]);

  // Clock ticker for updating "X seconds ago" counters
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(timer);
  }, []);

  // Real-Time Socket.IO Updates
  useEffect(() => {
    const socket = io(API_BASE);

    // 1. Live Bus Location & Telemetry Updates
    socket.on('busLocationUpdate', (data) => {
      setBuses((prev) =>
        prev.map((b) => {
          if (b._id === data.busId || b.busNumber === data.busNumber) {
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
        })
      );
    });

    // 2. Bus Status Updates (live, signal-lost, simulated)
    socket.on('busStatusUpdate', (data) => {
      setBuses((prev) =>
        prev.map((b) => {
          if (b._id === data.busId || b.busNumber === data.busNumber) {
            return {
              ...b,
              liveStatus: data.liveStatus
            };
          }
          return b;
        })
      );
    });

    // 3. Trip Lifecycle Updates (started, ended, auto-ended)
    socket.on('tripUpdate', (data) => {
      setTrips((prev) => {
        const existingIdx = prev.findIndex((t) => t._id === data.trip._id);
        if (existingIdx !== -1) {
          const updated = [...prev];
          updated[existingIdx] = {
            ...updated[existingIdx],
            ...data.trip,
            durationFormatted: data.trip.durationSeconds
              ? `${Math.floor(data.trip.durationSeconds / 60)}m ${data.trip.durationSeconds % 60}s`
              : updated[existingIdx].durationFormatted
          };
          return updated;
        } else {
          // Prepend newly started trip
          return [data.trip, ...prev];
        }
      });
    });

    return () => socket.disconnect();
  }, []);

  const formatRelativeTime = (dateStr) => {
    if (!dateStr) return 'Never';
    const diffSec = Math.floor((now - new Date(dateStr).getTime()) / 1000);
    if (diffSec < 5) return 'Just now';
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    return `${Math.floor(diffMin / 60)}h ago`;
  };

  const formatDuration = (startStr, endStr) => {
    if (!startStr) return '0s';
    const start = new Date(startStr).getTime();
    const end = endStr ? new Date(endStr).getTime() : now;
    const sec = Math.max(0, Math.floor((end - start) / 1000));
    return `${Math.floor(sec / 60)}m ${sec % 60}s`;
  };

  const getStatusBadge = (liveStatus) => {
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
    <div className="space-y-8 col-span-1 xl:col-span-2">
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
              {buses.map((b) => (
                <tr key={b._id} className="hover:bg-gray-50 transition-colors">
                  <td className="p-4 font-bold text-gray-900 flex items-center gap-2">
                    <span>🚍</span> {b.busNumber}
                  </td>
                  <td className="p-4 font-medium text-orange-600">
                    {b.assignedRoute ? b.assignedRoute.name : 'Unassigned'}
                  </td>
                  <td className="p-4">{getStatusBadge(b.liveStatus)}</td>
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
              {buses.length === 0 && (
                <tr>
                  <td colSpan="5" className="p-6 text-center text-gray-400 italic">
                    No vehicles found in fleet.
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
              {trips.map((t) => (
                <tr key={t._id} className="hover:bg-gray-50 transition-colors">
                  <td className="p-4 font-bold text-gray-900">
                    {t.bus ? t.bus.busNumber : 'Unknown'}
                  </td>
                  <td className="p-4 text-xs font-semibold text-gray-600">
                    {t.route ? t.route.name : '—'}
                  </td>
                  <td className="p-4 text-xs text-gray-600 font-medium">
                    {new Date(t.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </td>
                  <td className="p-4 text-xs text-gray-600 font-medium">
                    {t.endTime
                      ? new Date(t.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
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
              {trips.length === 0 && (
                <tr>
                  <td colSpan="7" className="p-6 text-center text-gray-400 italic">
                    No driver trips recorded yet.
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
