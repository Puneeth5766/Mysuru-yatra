import React, { useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

function playAlertChime() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    // Dual-tone chime: D5 (587.33Hz) -> A5 (880Hz)
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch (err) {
    // Autoplay policy restrictions before first user gesture
  }
}

export default function AdminMonitoringAlerts({ token, onLocateBus }) {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all'); // all, open, acknowledged, resolved
  const [typeFilter, setTypeFilter] = useState('all');

  // Audio mute state
  const [isMuted, setIsMuted] = useState(() => localStorage.getItem('admin_alert_muted') === 'true');

  // Desktop notifications
  const [desktopNotifEnabled, setDesktopNotifEnabled] = useState(
    () => typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted'
  );

  // Active toast banner for newest alert
  const [toast, setToast] = useState(null);
  const toastTimeoutRef = useRef(null);

  // Demo Tools state
  const [showDemoTools, setShowDemoTools] = useState(false);
  const [demoBuses, setDemoBuses] = useState([]);
  const [selectedDemoBus, setSelectedDemoBus] = useState('');
  const [demoActionLoading, setDemoActionLoading] = useState(false);
  const [demoFeedback, setDemoFeedback] = useState(null);

  // Socket reference
  const socketRef = useRef(null);

  const fetchAlerts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.append('status', statusFilter);
      if (typeFilter !== 'all') params.append('type', typeFilter);

      const res = await fetch(`${API_BASE}/api/admin/monitoring/alerts?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to load monitoring alerts');
      const data = await res.json();
      setAlerts(data.alerts || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, typeFilter]);

  // Initial fetch and fetch when filters change
  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  // Fetch available buses for demo tool dropdown
  useEffect(() => {
    fetch(`${API_BASE}/api/public/buses`)
      .then(r => r.json())
      .then(buses => {
        if (Array.isArray(buses)) {
          setDemoBuses(buses);
          if (buses.length > 0) setSelectedDemoBus(buses[0]._id);
        }
      })
      .catch(() => {});
  }, []);

  // Show Toast Helper
  const showToast = useCallback((msg, type = 'info', alertObj = null) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToast({ message: msg, type, alert: alertObj });
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 7000);
  }, []);

  // Socket.IO Setup
  useEffect(() => {
    if (!token) return;

    const socket = io(API_BASE, {
      auth: { token: `Bearer ${token}` },
      reconnectionAttempts: 10,
      reconnectionDelay: 2000
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('authenticate:admin', { token });
      // Re-fetch so reconnects don't miss alerts
      fetchAlerts();
    });

    socket.on('alert:raised', (newAlert) => {
      setAlerts(prev => {
        const existingIndex = prev.findIndex(a => a._id === newAlert._id);
        if (existingIndex >= 0) {
          const updated = [...prev];
          updated[existingIndex] = newAlert;
          return updated;
        }
        return [newAlert, ...prev];
      });

      // Play sound if not muted
      if (!isMuted) {
        playAlertChime();
      }

      // Show toast
      const busNum = newAlert.bus?.busNumber || 'Vehicle';
      showToast(`🚨 [${newAlert.type}] ${busNum}: ${newAlert.message}`, 'error', newAlert);

      // Desktop notification when in background
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        document.hidden
      ) {
        new Notification(`🚨 Mysore Yatra: ${newAlert.type}`, {
          body: `${busNum} - ${newAlert.message}`,
          icon: '/Mysuru(1).png'
        });
      }
    });

    socket.on('alert:acknowledged', (updatedAlert) => {
      setAlerts(prev => prev.map(a => a._id === updatedAlert._id ? updatedAlert : a));
    });

    socket.on('alert:resolved', (resolvedAlert) => {
      setAlerts(prev => prev.map(a => a._id === resolvedAlert._id ? resolvedAlert : a));
    });

    socket.on('alert:recovered', (data) => {
      showToast(`✅ [Recovered] Bus ${data.busNumber || ''} cleared: ${data.type}`, 'success');
      fetchAlerts();
    });

    return () => {
      socket.disconnect();
    };
  }, [token, isMuted, showToast, fetchAlerts]);

  // Handle Mute Toggle
  const toggleMute = () => {
    setIsMuted(prev => {
      const next = !prev;
      localStorage.setItem('admin_alert_muted', String(next));
      return next;
    });
  };

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

  // Handle Notification & Web Push Toggle
  const toggleDesktopNotification = async () => {
    if (!('Notification' in window)) {
      alert('Notifications are not supported by your browser.');
      return;
    }

    try {
      if (desktopNotifEnabled) {
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          try {
            const reg = await navigator.serviceWorker.ready;
            const sub = await reg.pushManager.getSubscription();
            if (sub) {
              await fetch(`${API_BASE}/api/admin/push/unsubscribe`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ endpoint: sub.endpoint })
              });
              await sub.unsubscribe();
            }
          } catch (e) {
            console.warn('[WebPush] Unsubscribe notice:', e);
          }
        }
        setDesktopNotifEnabled(false);
      } else {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          if ('serviceWorker' in navigator && 'PushManager' in window) {
            try {
              const reg = await navigator.serviceWorker.ready;
              const keyRes = await fetch(`${API_BASE}/api/admin/push/public-key`, {
                headers: { Authorization: `Bearer ${token}` }
              });
              if (keyRes.ok) {
                const { publicKey, available } = await keyRes.json();
                if (available && publicKey) {
                  const sub = await reg.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(publicKey)
                  });
                  await fetch(`${API_BASE}/api/admin/push/subscribe`, {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({ subscription: sub })
                  });
                }
              }
            } catch (pErr) {
              console.warn('[WebPush] Push registration notice:', pErr);
            }
          }
          setDesktopNotifEnabled(true);
        }
      }
    } catch (err) {
      console.warn('Error toggling notifications:', err);
    }
  };

  // Acknowledge Alert Action
  const handleAcknowledge = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/monitoring/alerts/${id}/acknowledge`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error('Could not acknowledge alert');
      const data = await res.json();
      setAlerts(prev => prev.map(a => a._id === id ? data.alert : a));
      showToast('Alert acknowledged', 'info');
    } catch (err) {
      alert(err.message);
    }
  };

  // Resolve Alert Action
  const handleResolve = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/monitoring/alerts/${id}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ resolvedReason: 'manual' })
      });
      if (!res.ok) throw new Error('Could not resolve alert');
      const data = await res.json();
      setAlerts(prev => prev.map(a => a._id === id ? data.alert : a));
      showToast('Alert resolved', 'success');
    } catch (err) {
      alert(err.message);
    }
  };

  // Demo Fault Simulation Trigger
  const handleTriggerFault = async (faultType) => {
    if (!selectedDemoBus) {
      alert('Please select a bus from the dropdown first.');
      return;
    }
    setDemoActionLoading(true);
    setDemoFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/api/admin/demo/fault/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          busId: selectedDemoBus,
          faultType
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Fault simulation failed');
      setDemoFeedback({ success: true, message: `Simulated '${faultType}' successfully.` });
      fetchAlerts();
    } catch (err) {
      setDemoFeedback({ success: false, message: err.message });
    } finally {
      setDemoActionLoading(false);
    }
  };

  // Time formatter helper
  const getTimeAgo = (dateStr) => {
    if (!dateStr) return '';
    const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  };

  // Severity style helper
  const getSeverityStyle = (sev) => {
    switch (sev) {
      case 'critical':
        return 'bg-red-50 text-red-800 border-red-300';
      case 'warning':
        return 'bg-amber-50 text-amber-800 border-amber-300';
      default:
        return 'bg-blue-50 text-blue-800 border-blue-300';
    }
  };

  // Type icon helper
  const getTypeBadge = (type) => {
    switch (type) {
      case 'TRIP_NOT_STARTED':
        return { label: 'Trip Not Started', icon: '⏱️', color: 'bg-orange-100 text-orange-900 border-orange-300' };
      case 'SIGNAL_LOST':
        return { label: 'Signal Lost', icon: '📡', color: 'bg-amber-100 text-amber-900 border-amber-300' };
      case 'GPS_OFF_EARLY':
        return { label: 'GPS Off Early', icon: '🛑', color: 'bg-red-100 text-red-900 border-red-300' };
      case 'PERMISSION_DENIED':
        return { label: 'Permission Denied', icon: '🚫', color: 'bg-rose-100 text-rose-900 border-rose-300' };
      default:
        return { label: type || 'Alert', icon: '⚠️', color: 'bg-gray-100 text-gray-800 border-gray-300' };
    }
  };

  const openCount = alerts.filter(a => a.status === 'open').length;

  return (
    <div className="space-y-6">
      {/* TOAST NOTIFICATION BANNER */}
      {toast && (
        <div className="fixed top-20 right-6 z-50 max-w-md w-full bg-white border-2 border-orange-400 rounded-2xl shadow-2xl p-4 transition-all duration-300 animate-bounce-once">
          <div className="flex items-start justify-between gap-3">
            <div className="text-sm font-bold text-gray-900 flex-1">
              {toast.message}
            </div>
            <button
              onClick={() => setToast(null)}
              className="text-gray-400 hover:text-gray-700 font-black text-sm px-1.5 py-0.5 rounded cursor-pointer"
            >
              ✕
            </button>
          </div>
          {toast.alert && toast.alert.status === 'open' && (
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => { handleAcknowledge(toast.alert._id); setToast(null); }}
                className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors"
              >
                Acknowledge Now
              </button>
            </div>
          )}
        </div>
      )}

      {/* TOP HERO & TOOLBAR */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
              <span>🚨</span>
              <span>Driver Monitoring & Operations Alerts</span>
            </h2>
            <span className={`px-2.5 py-1 rounded-full text-xs font-black uppercase tracking-wider ${openCount > 0 ? 'bg-red-600 text-white animate-pulse' : 'bg-green-100 text-green-800 border border-green-300'}`}>
              {openCount} Open
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1 font-medium">
            Real-time compliance watchdog: detects late start, silence (&gt;60s), premature stoppage, and location permissions.
          </p>
        </div>

        {/* CONTROLS: MUTE, NOTIFICATIONS, REFRESH, DEMO TOOLS */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={toggleMute}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs ${isMuted ? 'bg-gray-100 text-gray-600 border-gray-300' : 'bg-orange-50 text-orange-800 border-orange-300 hover:bg-orange-100'}`}
            title={isMuted ? 'Unmute alert chime' : 'Mute alert chime'}
          >
            <span>{isMuted ? '🔇' : '🔊'}</span>
            <span>{isMuted ? 'Muted' : 'Sound On'}</span>
          </button>

          <button
            type="button"
            onClick={toggleDesktopNotification}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs ${desktopNotifEnabled ? 'bg-green-50 text-green-800 border-green-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            title="Desktop push notifications"
          >
            <span>🔔</span>
            <span>{desktopNotifEnabled ? 'Desktop Notifs On' : 'Desktop Notifs'}</span>
          </button>

          <button
            type="button"
            onClick={fetchAlerts}
            className="px-3 py-1.5 bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <span>🔄</span>
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDemoTools(prev => !prev)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all shadow-2xs ${showDemoTools ? 'bg-mysore-gold text-gray-950 font-black shadow-sm' : 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100'}`}
          >
            <span>🛠️</span>
            <span>{showDemoTools ? 'Hide Demo Tools' : 'Demo Tools'}</span>
          </button>
        </div>
      </div>

      {/* DEMO FAULT TESTING CONTROLS (Hidden unless demo flag is toggled) */}
      {showDemoTools && (
        <div className="bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border-2 border-dashed border-amber-300 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xl">🛠️</span>
              <div>
                <h3 className="text-sm font-extrabold text-amber-950 uppercase tracking-wider">
                  Admin Demo Tools — Simulated Fault Injection
                </h3>
                <p className="text-xs text-amber-800">
                  Simulate driver non-compliance conditions without a physical phone to test live watchdog detection and auto-recovery.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-amber-900 bg-amber-200 px-2.5 py-1 rounded-full">
              Protected Admin Diagnostic
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center pt-2">
            <div className="md:col-span-1">
              <label className="block text-xs font-bold text-gray-700 mb-1">Select Target Fleet Bus</label>
              <select
                value={selectedDemoBus}
                onChange={(e) => setSelectedDemoBus(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
              >
                {demoBuses.map(b => (
                  <option key={b._id} value={b._id}>
                    {b.busNumber} ({b.assignedRoute?.name || 'No Route'})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3 flex flex-wrap gap-2 items-center">
              <button
                type="button"
                disabled={demoActionLoading}
                onClick={() => handleTriggerFault('trip_not_started')}
                className="px-3 py-2 bg-white hover:bg-orange-50 text-orange-900 border border-orange-300 font-bold text-xs rounded-xl transition-colors cursor-pointer shadow-2xs"
                title="Shift started >10m ago but driver never started trip"
              >
                1. Trip Not Started
              </button>

              <button
                type="button"
                disabled={demoActionLoading}
                onClick={() => handleTriggerFault('signal_lost')}
                className="px-3 py-2 bg-white hover:bg-amber-50 text-amber-900 border border-amber-300 font-bold text-xs rounded-xl transition-colors cursor-pointer shadow-2xs"
                title="Active trip has no GPS ping for >60 seconds"
              >
                2. Signal Lost (&gt;60s)
              </button>

              <button
                type="button"
                disabled={demoActionLoading}
                onClick={() => handleTriggerFault('gps_off_early')}
                className="px-3 py-2 bg-white hover:bg-red-50 text-red-900 border border-red-300 font-bold text-xs rounded-xl transition-colors cursor-pointer shadow-2xs"
                title="Trip ended or GPS cut >10m before scheduled shift end"
              >
                3. GPS Off Early
              </button>

              <button
                type="button"
                disabled={demoActionLoading}
                onClick={() => handleTriggerFault('permission_denied')}
                className="px-3 py-2 bg-white hover:bg-rose-50 text-rose-900 border border-rose-300 font-bold text-xs rounded-xl transition-colors cursor-pointer shadow-2xs"
                title="Driver phone reports location permission denied"
              >
                4. Permission Denied
              </button>

              <button
                type="button"
                disabled={demoActionLoading}
                onClick={() => handleTriggerFault('recover')}
                className="px-3.5 py-2 bg-green-600 hover:bg-green-700 text-white font-extrabold text-xs rounded-xl transition-colors cursor-pointer shadow-xs ml-auto"
                title="Simulate driver resuming pings normally to trigger auto-resolve"
              >
                ✓ Restore / Auto-Resolve
              </button>
            </div>
          </div>

          {demoFeedback && (
            <div className={`mt-3 p-2.5 rounded-xl text-xs font-bold ${demoFeedback.success ? 'bg-green-100 text-green-900 border border-green-300' : 'bg-red-100 text-red-900 border border-red-300'}`}>
              {demoFeedback.message}
            </div>
          )}
        </div>
      )}

      {/* FILTER BAR */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        {/* Status Filters */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-bold text-gray-500 mr-1">Status:</span>
          {['all', 'open', 'acknowledged', 'resolved'].map(st => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${statusFilter === st ? 'bg-gray-900 text-white shadow-xs' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
            >
              {st}
            </button>
          ))}
        </div>

        {/* Type Filter */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-gray-500">Alert Type:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="bg-gray-50 border border-gray-300 rounded-xl px-3 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer"
          >
            <option value="all">All Types</option>
            <option value="TRIP_NOT_STARTED">TRIP_NOT_STARTED</option>
            <option value="SIGNAL_LOST">SIGNAL_LOST</option>
            <option value="GPS_OFF_EARLY">GPS_OFF_EARLY</option>
            <option value="PERMISSION_DENIED">PERMISSION_DENIED</option>
          </select>
        </div>
      </div>

      {/* ALERTS FEED */}
      {loading && alerts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-gray-400 text-xs font-semibold">
          Loading active driver monitoring alerts...
        </div>
      ) : error ? (
        <div className="bg-red-50 border border-red-200 text-red-700 p-5 rounded-2xl text-xs font-bold">
          {error}
        </div>
      ) : alerts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
          <div className="w-12 h-12 bg-green-50 text-green-600 rounded-2xl flex items-center justify-center text-2xl mx-auto mb-3">
            ✓
          </div>
          <p className="text-sm font-bold text-gray-900">All Driver Units Compliant</p>
          <p className="text-xs text-gray-500 mt-1">No active compliance alerts matching the selected filters.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map(alert => {
            const typeInfo = getTypeBadge(alert.type);
            const busNumber = alert.bus?.busNumber || 'Unknown Bus';
            const routeName = alert.route?.displayName || alert.route?.name || 'Assigned Route';
            const isResolved = alert.status === 'resolved';
            const isAck = alert.status === 'acknowledged';

            return (
              <div
                key={alert._id}
                className={`bg-white rounded-2xl border p-4.5 shadow-xs transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${alert.status === 'open' ? 'border-orange-300 ring-1 ring-orange-200' : 'border-gray-200'}`}
              >
                {/* Left: Badge, Bus, Route, Message */}
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2.5 py-1 rounded-lg text-xs font-black border flex items-center gap-1 ${typeInfo.color}`}>
                      <span>{typeInfo.icon}</span>
                      <span>{typeInfo.label}</span>
                    </span>

                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border uppercase tracking-wider ${getSeverityStyle(alert.severity)}`}>
                      {alert.severity}
                    </span>

                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${isResolved ? 'bg-green-100 text-green-800' : isAck ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800 font-extrabold'}`}>
                      ● {alert.status}
                    </span>

                    <span className="text-[11px] text-gray-400 font-medium ml-auto md:ml-0">
                      {getTimeAgo(alert.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-base font-extrabold text-gray-900">{busNumber}</span>
                    <span className="text-xs font-semibold text-gray-500">Route: {routeName}</span>
                    {alert.shift && (
                      <span className="text-[11px] text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-md font-bold">
                        Shift: {alert.shift.startTime} - {alert.shift.endTime}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-gray-700 font-medium leading-relaxed">
                    {alert.message}
                  </p>

                  {isResolved && (
                    <div className="text-[11px] text-green-700 font-semibold flex items-center gap-1.5 pt-0.5">
                      <span>✓ Resolved:</span>
                      <span className="capitalize">{alert.resolvedReason || 'auto'}</span>
                      {alert.resolvedAt && <span>({getTimeAgo(alert.resolvedAt)})</span>}
                    </div>
                  )}

                  {isAck && (
                    <div className="text-[11px] text-amber-700 font-semibold flex items-center gap-1.5 pt-0.5">
                      <span>👁️ Acknowledged by:</span>
                      <span>{alert.acknowledgedBy || 'Admin'}</span>
                      {alert.acknowledgedAt && <span>({getTimeAgo(alert.acknowledgedAt)})</span>}
                    </div>
                  )}
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-2 flex-wrap md:flex-nowrap justify-end pt-2 md:pt-0 border-t md:border-t-0 border-gray-100">
                  {/* Center on Map button */}
                  <button
                    type="button"
                    onClick={() => {
                      if (onLocateBus && alert.bus) {
                        onLocateBus(alert.bus);
                      } else {
                        window.open(`/?busId=${alert.bus?._id || alert.bus}`, '_blank');
                      }
                    }}
                    className="px-3 py-2 bg-gray-50 hover:bg-gray-100 text-gray-800 border border-gray-200 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    title="Center live map on bus position"
                  >
                    <span>📍</span>
                    <span>Locate on Map</span>
                  </button>

                  {/* Acknowledge button */}
                  {alert.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => handleAcknowledge(alert._id)}
                      className="px-3 py-2 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shadow-xs"
                    >
                      Acknowledge
                    </button>
                  )}

                  {/* Resolve button */}
                  {alert.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => handleResolve(alert._id)}
                      className="px-3 py-2 bg-green-600 hover:bg-green-700 active:bg-green-800 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shadow-xs"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
