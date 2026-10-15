import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { io } from 'socket.io-client';
import QRCode from 'qrcode';
import { useLanguage } from '../context/LanguageContext';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function AdminFleetDashboard({ token, onSwitchToDrivers, onSwitchToExport }) {
  const { t } = useLanguage();
  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all', 'live', 'simulated', 'offline', 'signal-lost'
  const [routeFilter, setRouteFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [now, setNow] = useState(Date.now());

  // Driver Code & QR Modal State
  const [codeModal, setCodeModal] = useState({
    open: false,
    busNumber: '',
    busId: '',
    code: '',
    qrUrl: ''
  });
  const [copied, setCopied] = useState(false);
  const [codeLoading, setCodeLoading] = useState(false);

  // Quick Assign Driver Modal State
  const [assignModal, setAssignModal] = useState({
    open: false,
    bus: null,
    selectedDriverId: ''
  });

  // Quick Create Bus Modal State
  const [createBusModal, setCreateBusModal] = useState(false);
  const [newBus, setNewBus] = useState({ busNumber: '', capacity: 40, assignedRoute: '', status: 'active' });

  // Clock ticker for "X seconds ago" counters
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(timer);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [busesRes, routesRes, driversRes] = await Promise.all([
        fetch(`${API_BASE}/api/buses`, { headers }),
        fetch(`${API_BASE}/api/routes`, { headers }),
        fetch(`${API_BASE}/api/admin/drivers`, { headers })
      ]);

      if (busesRes.ok) setBuses(await busesRes.json());
      if (routesRes.ok) setRoutes(await routesRes.json());
      if (driversRes.ok) setDrivers(await driversRes.json());
    } catch (err) {
      console.error('Fleet fetch error:', err);
      setError('Could not connect to fleet operations API.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Real-Time Socket.IO Telemetry
  useEffect(() => {
    let socket;
    try {
      socket = io(API_BASE);

      socket.on('busLocationUpdate', (data) => {
        if (!data) return;
        setBuses((prev) =>
          prev.map((b) => {
            if (b._id === data.busId || b.busNumber === data.busNumber) {
              return {
                ...b,
                liveStatus: data.liveStatus || b.liveStatus,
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

      socket.on('busStatusUpdate', (data) => {
        if (!data) return;
        setBuses((prev) =>
          prev.map((b) => {
            if (b._id === data.busId || b.busNumber === data.busNumber) {
              return { ...b, liveStatus: data.liveStatus };
            }
            return b;
          })
        );
      });
    } catch (e) {
      console.warn('Socket error in Fleet Dashboard:', e);
    }

    return () => {
      if (socket) socket.disconnect();
    };
  }, []);

  // Fleet KPIs
  const kpis = useMemo(() => {
    const total = buses.length;
    const live = buses.filter(b => b.status === 'active' && b.liveStatus === 'live').length;
    const simulated = buses.filter(b => b.status === 'active' && b.liveStatus === 'simulated').length;
    const signalLost = buses.filter(b => b.status === 'active' && b.liveStatus === 'signal-lost').length;
    const offline = buses.filter(b => b.status === 'inactive').length;
    const withDriver = buses.filter(b => b.assignedDriver).length;
    return { total, live, simulated, signalLost, offline, withDriver };
  }, [buses]);

  // Filtered Buses
  const filteredBuses = useMemo(() => {
    return buses.filter((b) => {
      // Filter by Operating Mode
      if (filterMode === 'live' && !(b.status === 'active' && b.liveStatus === 'live')) return false;
      if (filterMode === 'simulated' && !(b.status === 'active' && b.liveStatus === 'simulated')) return false;
      if (filterMode === 'signal-lost' && !(b.status === 'active' && b.liveStatus === 'signal-lost')) return false;
      if (filterMode === 'offline' && b.status !== 'inactive') return false;

      // Filter by Route
      if (routeFilter && (!b.assignedRoute || b.assignedRoute._id !== routeFilter)) return false;

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const busNum = (b.busNumber || '').toLowerCase();
        const routeName = (b.assignedRoute?.name || '').toLowerCase();
        const driverName = (b.assignedDriver?.name || '').toLowerCase();
        const driverBadge = (b.assignedDriver?.badgeNumber || '').toLowerCase();
        if (!busNum.includes(q) && !routeName.includes(q) && !driverName.includes(q) && !driverBadge.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [buses, filterMode, routeFilter, searchQuery]);

  // Format Helpers
  const formatRelativeTime = (dateVal) => {
    if (!dateVal) return 'Never';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return 'Never';
    const diffSec = Math.floor((now - d.getTime()) / 1000);
    if (diffSec < 5) return 'Just now';
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    return `${Math.floor(diffMin / 60)}h ago`;
  };

  // Generate Driver Access Code & Create Login QR Code
  const handleGenerateCode = async (bus) => {
    if (bus.hasDriverCode) {
      const ok = window.confirm(
        `Bus ${bus.busNumber} already has an active driver code.\n\nGenerating a new code will immediately invalidate the existing code. Proceed?`
      );
      if (!ok) return;
    }

    setCodeLoading(true);
    setCopied(false);
    try {
      const res = await fetch(`${API_BASE}/api/buses/${bus._id}/driver-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to generate code');

      // Generate Driver Phone Deep Link QR Code
      const driverUrl = `${window.location.origin}/driver?bus=${encodeURIComponent(bus.busNumber)}&code=${encodeURIComponent(data.driverCode)}`;
      const qrDataUrl = await QRCode.toDataURL(driverUrl, {
        width: 260,
        margin: 2,
        color: { dark: '#111827', light: '#ffffff' }
      });

      setCodeModal({
        open: true,
        busNumber: bus.busNumber,
        busId: bus._id,
        code: data.driverCode,
        qrUrl: qrDataUrl
      });
      fetchData();
    } catch (err) {
      alert(`Error generating code: ${err.message}`);
    } finally {
      setCodeLoading(false);
    }
  };

  // Revoke Driver Access Code
  const handleRevokeCode = async (bus) => {
    if (!window.confirm(`Revoke driver access code for Bus ${bus.busNumber}? Active driver sessions will end immediately.`)) return;
    try {
      const res = await fetch(`${API_BASE}/api/buses/${bus._id}/driver-code`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchData();
      }
    } catch (err) {
      alert(`Error revoking code: ${err.message}`);
    }
  };

  // Toggle Bus Status (Active / Offline)
  const handleToggleStatus = async (bus) => {
    const nextStatus = bus.status === 'active' ? 'inactive' : 'active';
    try {
      const res = await fetch(`${API_BASE}/api/buses/${bus._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status: nextStatus })
      });
      if (res.ok) fetchData();
    } catch (err) {
      console.error('Failed to toggle status', err);
    }
  };

  // Quick Route Reassignment
  const handleReassignRoute = async (busId, newRouteId) => {
    try {
      const res = await fetch(`${API_BASE}/api/buses/${busId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ assignedRoute: newRouteId || null })
      });
      if (res.ok) fetchData();
    } catch (err) {
      console.error('Failed to update route assignment', err);
    }
  };

  // Quick Driver Assignment
  const handleAssignDriverSubmit = async (e) => {
    e.preventDefault();
    if (!assignModal.selectedDriverId || !assignModal.bus) return;

    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          driverId: assignModal.selectedDriverId,
          busId: assignModal.bus._id
        })
      });

      if (res.ok) {
        setAssignModal({ open: false, bus: null, selectedDriverId: '' });
        fetchData();
      } else {
        const data = await res.json();
        alert(data.message || 'Failed to assign driver');
      }
    } catch (err) {
      alert(`Assignment error: ${err.message}`);
    }
  };

  // Quick Driver Unassignment
  const handleUnassignDriver = async (bus) => {
    if (!window.confirm(`Unassign driver from Bus ${bus.busNumber}?`)) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers/unassign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ busId: bus._id })
      });
      if (res.ok) fetchData();
    } catch (err) {
      console.error('Failed to unassign driver', err);
    }
  };

  // Create Bus Registration
  const handleCreateBus = async (e) => {
    e.preventDefault();
    if (!newBus.busNumber) return;
    try {
      const res = await fetch(`${API_BASE}/api/buses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          busNumber: newBus.busNumber.toUpperCase().trim(),
          capacity: Number(newBus.capacity) || 40,
          assignedRoute: newBus.assignedRoute || null,
          status: newBus.status
        })
      });

      if (res.ok) {
        setNewBus({ busNumber: '', capacity: 40, assignedRoute: '', status: 'active' });
        setCreateBusModal(false);
        fetchData();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to register bus');
      }
    } catch (err) {
      alert(`Error registering bus: ${err.message}`);
    }
  };

  // Decommission Bus
  const handleDeleteBus = async (id, busNum) => {
    if (!window.confirm(`Decommission vehicle ${busNum}? All telemetry and driver links will be severed.`)) return;
    try {
      const res = await fetch(`${API_BASE}/api/buses/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) fetchData();
    } catch (err) {
      alert(`Failed to delete bus: ${err.message}`);
    }
  };

  const copyCodeToClipboard = () => {
    if (codeModal.code) {
      navigator.clipboard.writeText(codeModal.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="space-y-6">
      {/* HEADER BAR */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h2 className="text-xl font-black text-gray-900 flex items-center gap-2">
            <span>🚍</span>
            <span>{t('admin_fleet_dashboard')}</span>
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            {t('admin_fleet_desc')}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setCreateBusModal(true)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition shadow-sm cursor-pointer flex items-center gap-1.5"
          >
            <span>+</span>
            <span>Register Vehicle</span>
          </button>
          <a
            href={`${API_BASE}/api/admin/export/fleet?format=csv`}
            download
            className="px-3.5 py-2 bg-white hover:bg-gray-50 text-gray-700 font-bold rounded-xl text-xs border border-gray-200 transition shadow-xs cursor-pointer flex items-center gap-1.5"
          >
            <span>📥</span>
            <span>Export Fleet CSV</span>
          </a>
          <button
            onClick={fetchData}
            className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition cursor-pointer"
            title="Refresh Fleet Data"
          >
            ↻
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold">
          ⚠️ {error}
        </div>
      )}

      {/* FLEET KPI SUMMARY METRICS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-gray-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">
            {t('total_fleet')}
          </div>
          <div className="text-2xl font-black text-gray-900 font-mono">{kpis.total}</div>
          <div className="text-[10px] text-gray-400 mt-0.5">Registered Units</div>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
            {t('live_buses')}
          </div>
          <div className="text-2xl font-black text-emerald-900 font-mono">{kpis.live}</div>
          <div className="text-[10px] text-emerald-700 mt-0.5">Driver Phone GPS</div>
        </div>

        <div className="bg-sky-50 border border-sky-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-sky-800 uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-500"></span>
            {t('simulated_buses')}
          </div>
          <div className="text-2xl font-black text-sky-900 font-mono">{kpis.simulated}</div>
          <div className="text-[10px] text-sky-700 mt-0.5">Automated Loop</div>
        </div>

        <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-amber-800 uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500"></span>
            {t('signal_lost')}
          </div>
          <div className="text-2xl font-black text-amber-900 font-mono">{kpis.signalLost}</div>
          <div className="text-[10px] text-amber-700 mt-0.5">Pending Ping (&gt;60s)</div>
        </div>

        <div className="bg-gray-100 border border-gray-300 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1">
            {t('offline_buses')}
          </div>
          <div className="text-2xl font-black text-gray-700 font-mono">{kpis.offline}</div>
          <div className="text-[10px] text-gray-500 mt-0.5">Depot Parked</div>
        </div>

        <div className="bg-purple-50 border border-purple-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-purple-800 uppercase tracking-wider mb-1">
            Drivers Assigned
          </div>
          <div className="text-2xl font-black text-purple-900 font-mono">
            {kpis.withDriver} / {kpis.total}
          </div>
          <div className="text-[10px] text-purple-700 mt-0.5">Active Pairings</div>
        </div>
      </div>

      {/* FILTER & SEARCH BAR */}
      <div className="bg-white border border-gray-200 p-4 rounded-xl shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Mode Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {[
            { id: 'all', label: `All (${kpis.total})` },
            { id: 'live', label: `🟢 Live (${kpis.live})` },
            { id: 'simulated', label: `🔵 Simulated (${kpis.simulated})` },
            { id: 'signal-lost', label: `🟡 Lost (${kpis.signalLost})` },
            { id: 'offline', label: `⚪ Offline (${kpis.offline})` }
          ].map((pill) => (
            <button
              key={pill.id}
              onClick={() => setFilterMode(pill.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                filterMode === pill.id
                  ? 'bg-gray-900 text-white shadow-xs'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Route Filter & Search Input */}
        <div className="flex items-center gap-2">
          <select
            value={routeFilter}
            onChange={(e) => setRouteFilter(e.target.value)}
            className="bg-gray-50 border border-gray-300 text-gray-900 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            <option value="">All Corridors</option>
            {routes.map((r) => (
              <option key={r._id} value={r._id}>
                {r.displayName || r.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bus, route, or driver..."
              className="bg-gray-50 border border-gray-300 text-gray-900 text-xs rounded-lg pl-7 pr-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-500 w-48 sm:w-60"
            />
            <span className="absolute left-2.5 top-2 text-gray-400 text-xs">🔍</span>
          </div>
        </div>
      </div>

      {/* FLEET MATRIX TABLE */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-bold uppercase text-[10px]">
              <tr>
                <th className="p-3.5">Bus Unit ID</th>
                <th className="p-3.5">Assigned Route</th>
                <th className="p-3.5">Operating Mode</th>
                <th className="p-3.5">Live Telemetry</th>
                <th className="p-3.5">Assigned Driver</th>
                <th className="p-3.5">Driver Code</th>
                <th className="p-3.5 text-right">Operations & Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {filteredBuses.map((bus) => {
                const isLive = bus.status === 'active' && bus.liveStatus === 'live';
                const isSim = bus.status === 'active' && bus.liveStatus === 'simulated';
                const isLost = bus.status === 'active' && bus.liveStatus === 'signal-lost';
                const isOffline = bus.status === 'inactive';

                return (
                  <tr key={bus._id} className="hover:bg-gray-50/70 transition-colors">
                    {/* Bus Number & Capacity */}
                    <td className="p-3.5">
                      <div className="flex items-center gap-2">
                        <span className="text-base">🚍</span>
                        <div>
                          <div className="font-mono font-black text-gray-900 text-sm">{bus.busNumber}</div>
                          <div className="text-[10px] text-gray-400">Capacity: {bus.capacity || 40} seats</div>
                        </div>
                      </div>
                    </td>

                    {/* Route Reassignment Selector */}
                    <td className="p-3.5">
                      <select
                        value={bus.assignedRoute?._id || ''}
                        onChange={(e) => handleReassignRoute(bus._id, e.target.value)}
                        className="bg-transparent hover:bg-gray-100 border border-transparent hover:border-gray-300 rounded px-1.5 py-1 text-xs font-semibold text-orange-700 focus:outline-none focus:bg-white focus:border-orange-500 cursor-pointer max-w-[200px] truncate"
                        title="Click to reassign route"
                      >
                        <option value="">Unassigned</option>
                        {routes.map((r) => (
                          <option key={r._id} value={r._id}>
                            {r.displayName || r.name}
                          </option>
                        ))}
                      </select>
                      <div className="text-[10px] text-gray-400 pl-1.5">
                        {bus.assignedRoute?.dataSource === 'real-depot' ? 'Depot Recorded' : 'Demo Corridor'}
                      </div>
                    </td>

                    {/* Operating Status Badge */}
                    <td className="p-3.5">
                      {isLive && (
                        <span className="inline-flex items-center gap-1.5 font-bold text-[11px] text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-full">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                          Live (Driver Phone)
                        </span>
                      )}
                      {isSim && (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[11px] text-sky-800 bg-sky-100 border border-sky-300 px-2.5 py-1 rounded-full">
                          <span className="w-2 h-2 rounded-full bg-sky-500"></span>
                          Simulated Track
                        </span>
                      )}
                      {isLost && (
                        <span className="inline-flex items-center gap-1.5 font-bold text-[11px] text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-full">
                          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                          Signal Lost
                        </span>
                      )}
                      {isOffline && (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[11px] text-gray-500 bg-gray-100 border border-gray-300 px-2.5 py-1 rounded-full">
                          <span className="w-2 h-2 rounded-full bg-gray-400"></span>
                          Offline / Parked
                        </span>
                      )}
                    </td>

                    {/* Telemetry (Speed & Last Ping) */}
                    <td className="p-3.5">
                      <div className="font-mono font-bold text-gray-900">
                        {bus.currentLocation?.speed !== undefined ? `${bus.currentLocation.speed} km/h` : '0 km/h'}
                      </div>
                      <div className="text-[10px] text-gray-400">
                        Ping: {formatRelativeTime(bus.currentLocation?.updatedAt)}
                      </div>
                    </td>

                    {/* Assigned Driver */}
                    <td className="p-3.5">
                      {bus.assignedDriver ? (
                        <div className="flex items-center gap-2">
                          <div>
                            <div className="font-bold text-gray-900 flex items-center gap-1">
                              <span>👨‍✈️</span>
                              <span>{bus.assignedDriver.name}</span>
                            </div>
                            <div className="text-[10px] text-gray-500 font-mono">
                              {bus.assignedDriver.badgeNumber} • {bus.assignedDriver.phone}
                            </div>
                          </div>
                          <button
                            onClick={() => handleUnassignDriver(bus)}
                            title="Unassign driver"
                            className="text-gray-400 hover:text-rose-600 text-[11px] p-1 cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setAssignModal({ open: true, bus, selectedDriverId: '' })}
                          className="text-xs font-semibold text-orange-600 hover:text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
                        >
                          + Assign Driver
                        </button>
                      )}
                    </td>

                    {/* Driver Code Management */}
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5">
                        {bus.hasDriverCode ? (
                          <>
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                              Active
                            </span>
                            <button
                              onClick={() => handleGenerateCode(bus)}
                              title="Generate new code (invalidates existing code)"
                              className="text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-1 rounded transition cursor-pointer"
                            >
                              New Code
                            </button>
                            <button
                              onClick={() => handleRevokeCode(bus)}
                              title="Revoke access"
                              className="text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2 py-1 rounded transition cursor-pointer"
                            >
                              Revoke
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => handleGenerateCode(bus)}
                            className="text-[11px] font-bold text-white bg-orange-600 hover:bg-orange-700 px-2.5 py-1 rounded-lg shadow-xs transition cursor-pointer flex items-center gap-1"
                          >
                            <span>🔑</span>
                            <span>Generate Code</span>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="p-3.5 text-right space-x-2">
                      <button
                        onClick={() => handleToggleStatus(bus)}
                        className={`px-2.5 py-1 rounded font-bold text-[11px] transition cursor-pointer ${
                          bus.status === 'active'
                            ? 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {bus.status === 'active' ? 'Set Offline' : 'Set Active'}
                      </button>
                      <button
                        onClick={() => handleDeleteBus(bus._id, bus.busNumber)}
                        className="text-gray-400 hover:text-rose-600 font-semibold text-[11px] transition cursor-pointer"
                        title="Decommission vehicle"
                      >
                        Decommission
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredBuses.length === 0 && !loading && (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-gray-400 italic">
                    No vehicles found matching the selected filters.
                  </td>
                </tr>
              )}

              {loading && (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-gray-400">
                    Loading live fleet status...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* DRIVER ACCESS CODE & QR LOGIN MODAL */}
      {codeModal.open && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-gray-200 space-y-4">
            <div className="text-center">
              <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center text-2xl mx-auto mb-2">
                🔑
              </div>
              <h4 className="text-lg font-black text-gray-900">Driver Phone Access Code</h4>
              <p className="text-xs text-gray-500">
                Assigned to Vehicle: <strong className="text-gray-900 font-mono">{codeModal.busNumber}</strong>
              </p>
            </div>

            {/* Generated Code Display */}
            <div className="bg-gray-50 border-2 border-orange-500 rounded-xl p-3 text-center">
              <div className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-0.5">Access Code</div>
              <div className="text-3xl font-black font-mono tracking-widest text-gray-900">
                {codeModal.code}
              </div>
            </div>

            {/* QR Code for Driver Smartphone */}
            {codeModal.qrUrl && (
              <div className="bg-gray-50 rounded-xl p-3 border border-gray-200 text-center">
                <div className="text-[11px] font-bold text-gray-700 mb-2">
                  📱 Scan on Driver's Phone to Auto-Login
                </div>
                <div className="flex justify-center">
                  <img
                    src={codeModal.qrUrl}
                    alt="Driver Login QR Code"
                    className="w-44 h-44 rounded-lg border border-gray-300 p-1 bg-white shadow-xs"
                  />
                </div>
                <p className="text-[10px] text-gray-400 mt-1.5">
                  Point phone camera at this QR code to open the driver tracking console with credentials pre-filled.
                </p>
              </div>
            )}

            <div className="bg-amber-50 border border-amber-200 text-amber-800 text-[11px] p-2.5 rounded-lg leading-relaxed">
              ⚠️ <strong>Single Display Notice:</strong> This code is stored in the database as a cryptographic bcrypt hash. Copy it now or provide the QR code to the driver.
            </div>

            <div className="flex gap-2 pt-1">
              <button
                onClick={copyCodeToClipboard}
                className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow-sm cursor-pointer"
              >
                {copied ? '✓ Copied Code!' : '📋 Copy Code'}
              </button>
              <button
                onClick={() => setCodeModal({ open: false, busNumber: '', busId: '', code: '', qrUrl: '' })}
                className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK ASSIGN DRIVER MODAL */}
      {assignModal.open && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-gray-200 space-y-4">
            <h4 className="text-base font-black text-gray-900 flex items-center gap-2">
              <span>👨‍✈️</span>
              <span>Assign Driver to {assignModal.bus?.busNumber}</span>
            </h4>

            <form onSubmit={handleAssignDriverSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-gray-700 font-bold mb-1">Select Driver</label>
                <select
                  value={assignModal.selectedDriverId}
                  onChange={(e) => setAssignModal({ ...assignModal, selectedDriverId: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  required
                >
                  <option value="">-- Choose Driver from Roster --</option>
                  {drivers.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name} ({d.badgeNumber}) — {d.shift} shift {d.assignedBus ? `[currently on ${d.assignedBus.busNumber}]` : '[available]'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl transition cursor-pointer"
                >
                  Confirm Assignment
                </button>
                <button
                  type="button"
                  onClick={() => setAssignModal({ open: false, bus: null, selectedDriverId: '' })}
                  className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REGISTER NEW BUS MODAL */}
      {createBusModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-gray-200 space-y-4">
            <h4 className="text-base font-black text-gray-900 flex items-center gap-2">
              <span>🚍</span>
              <span>Register New Fleet Vehicle</span>
            </h4>

            <form onSubmit={handleCreateBus} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-700 font-bold mb-1">Bus Unit ID / Registration *</label>
                <input
                  type="text"
                  value={newBus.busNumber}
                  onChange={(e) => setNewBus({ ...newBus, busNumber: e.target.value.toUpperCase() })}
                  placeholder="e.g. KA-09-F-1004"
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 uppercase font-mono font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Seating Capacity</label>
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={newBus.capacity}
                  onChange={(e) => setNewBus({ ...newBus, capacity: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Assigned Route</label>
                <select
                  value={newBus.assignedRoute}
                  onChange={(e) => setNewBus({ ...newBus, assignedRoute: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="">Unassigned</option>
                  {routes.map((r) => (
                    <option key={r._id} value={r._id}>
                      {r.displayName || r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Initial Status</label>
                <select
                  value={newBus.status}
                  onChange={(e) => setNewBus({ ...newBus, status: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="active">Active (On Duty)</option>
                  <option value="inactive">Offline (Parked in Depot)</option>
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition cursor-pointer"
                >
                  Save Vehicle
                </button>
                <button
                  type="button"
                  onClick={() => setCreateBusModal(false)}
                  className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
