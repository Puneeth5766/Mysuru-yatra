import React, { useState, useEffect, useRef, useCallback } from 'react';
import InstallButton from '../components/InstallButton';

// Dynamic API URL for localhost or mobile phone testing over local network
const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

const PING_INTERVAL_MS = 5000;
const MAX_QUEUE_SIZE = 300;

export default function DriverPage() {
  // Session & Authentication
  const [token, setToken] = useState(() => localStorage.getItem('driverToken') || '');
  const [bus, setBus] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('driverBus')) || null;
    } catch {
      return null;
    }
  });

  // Login Form States
  const [availableBuses, setAvailableBuses] = useState([]);
  const [busIdentifier, setBusIdentifier] = useState('');
  const [driverCode, setDriverCode] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Consent & Trip State
  const [hasConsented, setHasConsented] = useState(() => localStorage.getItem('driverConsent') === 'true');
  const [activeTrip, setActiveTrip] = useState(null);
  const [tripActionLoading, setTripActionLoading] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [tripError, setTripError] = useState('');

  // GPS & Telemetry
  const [gpsStatus, setGpsStatus] = useState('idle'); // idle, acquiring, active, error, denied
  const [gpsErrorMsg, setGpsErrorMsg] = useState('');
  const [currentCoords, setCurrentCoords] = useState(null); // { latitude, longitude, accuracy, speed, heading, altitude }
  const [lastSentTime, setLastSentTime] = useState(null);
  const [secondsSinceLastSend, setSecondsSinceLastSend] = useState(null);
  const [queueCount, setQueueCount] = useState(0);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [wakeLockSupported, setWakeLockSupported] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [serverRejectionMsg, setServerRejectionMsg] = useState('');

  // Refs for tracking mutable state in timers/callbacks
  const watchIdRef = useRef(null);
  const latestCoordsRef = useRef(null);
  const sendIntervalRef = useRef(null);
  const wakeLockRef = useRef(null);
  const activeTripRef = useRef(null);
  const tokenRef = useRef(token);

  activeTripRef.current = activeTrip;
  tokenRef.current = token;

  // HTTPS Security Check
  const isSecureOrigin = window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  // 1. Initial Data Fetch: Buses for quick-pick
  useEffect(() => {
    if (!token) {
      fetch(`${API_BASE}/api/public/buses`)
        .then(res => res.json())
        .then(data => {
          if (Array.isArray(data)) setAvailableBuses(data);
        })
        .catch(() => {});
    }
  }, [token]);

  // 2. Network Status Listeners
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // 3. Load & Resume Existing Active Trip on Page Refresh
  useEffect(() => {
    if (token) {
      fetch(`${API_BASE}/api/driver/trip/current`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(res => {
          if (res.status === 401) {
            handleLogout('Session expired or driver access code revoked. Please sign in again.');
            return null;
          }
          return res.json();
        })
        .then(data => {
          if (data && data.trip) {
            setActiveTrip(data.trip);
          }
        })
        .catch(() => {});
    }
  }, [token]);

  // 4. Update "Seconds Since Last Send" Counter
  useEffect(() => {
    const timer = setInterval(() => {
      if (lastSentTime) {
        setSecondsSinceLastSend(Math.floor((Date.now() - lastSentTime) / 1000));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lastSentTime]);

  // 5. Offline Queue Management Helpers
  const getQueue = useCallback(() => {
    try {
      return JSON.parse(localStorage.getItem('driver_ping_queue')) || [];
    } catch {
      return [];
    }
  }, []);

  const saveQueue = useCallback((queue) => {
    try {
      localStorage.setItem('driver_ping_queue', JSON.stringify(queue));
      setQueueCount(queue.length);
    } catch {}
  }, []);

  const clearQueue = useCallback(() => {
    localStorage.removeItem('driver_ping_queue');
    setQueueCount(0);
  }, []);

  // Update initial queue count
  useEffect(() => {
    setQueueCount(getQueue().length);
  }, [getQueue]);

  // 6. Screen Wake Lock API
  const requestWakeLock = useCallback(async () => {
    if ('wakeLock' in navigator) {
      try {
        const lock = await navigator.wakeLock.request('screen');
        wakeLockRef.current = lock;
        setWakeLockActive(true);
        lock.addEventListener('release', () => {
          setWakeLockActive(false);
        });
      } catch (err) {
        setWakeLockActive(false);
      }
    } else {
      setWakeLockSupported(false);
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  // Re-acquire wake lock if page becomes visible again
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && activeTripRef.current) {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [requestWakeLock]);

  // 7. Flush Queued Pings or Send Current Ping
  const sendPingsToServer = useCallback(async (currentPing) => {
    if (!tokenRef.current || !activeTripRef.current) return;

    let queue = getQueue();

    // Add current ping to queue if available
    if (currentPing) {
      queue.push(currentPing);
      // Cap queue size
      if (queue.length > MAX_QUEUE_SIZE) {
        queue = queue.slice(queue.length - MAX_QUEUE_SIZE);
      }
    }

    if (queue.length === 0) return;

    // If offline, store in queue and exit
    if (!navigator.onLine) {
      saveQueue(queue);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/driver/location`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`
        },
        body: JSON.stringify({ pings: queue, clientStatus: 'ok' })
      });

      const data = await res.json();

      if (res.status === 401) {
        handleLogout('Session expired or revoked. Please sign in again.');
        return;
      }

      if (!res.ok) {
        setServerRejectionMsg(data.message || 'Server rejected ping data');
        saveQueue(queue); // Keep in queue to retry
        return;
      }

      // Success: clear transmitted queue
      clearQueue();
      setLastSentTime(Date.now());
      setServerRejectionMsg('');
    } catch (err) {
      // Network failure: retain in storage queue
      saveQueue(queue);
    }
  }, [getQueue, saveQueue, clearQueue]);

  // 8. Start / Stop Geolocation Watcher
  const startGpsWatcher = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsErrorMsg('GPS / Geolocation is not supported by your browser.');
      return;
    }

    setGpsStatus('acquiring');
    setGpsErrorMsg('');

    const options = {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    };

    const success = (pos) => {
      setGpsStatus('active');
      setGpsErrorMsg('');

      const speedKmh = (pos.coords.speed !== null && pos.coords.speed >= 0)
        ? Math.round(pos.coords.speed * 3.6 * 10) / 10
        : null;

      const telemetry = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy),
        speed: speedKmh,
        heading: (pos.coords.heading !== null && !isNaN(pos.coords.heading)) ? Math.round(pos.coords.heading) : null,
        altitude: pos.coords.altitude ? Math.round(pos.coords.altitude) : null,
        timestamp: pos.timestamp || Date.now()
      };

      setCurrentCoords(telemetry);
      latestCoordsRef.current = telemetry;
    };

    const error = (err) => {
      let reportedStatus = 'error';
      if (err.code === 1) { // PERMISSION_DENIED
        reportedStatus = 'permission_denied';
        setGpsStatus('denied');
        setGpsErrorMsg('Location access was denied. Please allow location permissions in your browser address bar.');
      } else if (err.code === 2) { // POSITION_UNAVAILABLE
        reportedStatus = 'position_unavailable';
        setGpsStatus('error');
        setGpsErrorMsg('GPS signal unavailable. Ensure location is enabled in your phone settings.');
      } else if (err.code === 3) { // TIMEOUT
        reportedStatus = 'timeout';
        setGpsStatus('acquiring');
      } else {
        setGpsStatus('acquiring');
      }

      // Minimum lightweight reporting hook for driver-monitoring client status
      if (tokenRef.current) {
        fetch(`${API_BASE}/api/driver/status`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenRef.current}`
          },
          body: JSON.stringify({ status: reportedStatus })
        }).catch(() => {});
      }
    };

    watchIdRef.current = navigator.geolocation.watchPosition(success, error, options);

    // Setup 5-second recurring transmission interval
    if (sendIntervalRef.current) clearInterval(sendIntervalRef.current);
    sendIntervalRef.current = setInterval(() => {
      if (latestCoordsRef.current) {
        sendPingsToServer({ ...latestCoordsRef.current });
      }
    }, PING_INTERVAL_MS);
  }, [sendPingsToServer]);

  const stopGpsWatcher = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (sendIntervalRef.current) {
      clearInterval(sendIntervalRef.current);
      sendIntervalRef.current = null;
    }
    setGpsStatus('idle');
    setCurrentCoords(null);
    latestCoordsRef.current = null;
  }, []);

  // 9. Manage Active Trip lifecycle
  useEffect(() => {
    if (activeTrip && hasConsented) {
      startGpsWatcher();
      requestWakeLock();
    } else {
      stopGpsWatcher();
      releaseWakeLock();
    }

    return () => {
      stopGpsWatcher();
      releaseWakeLock();
    };
  }, [activeTrip, hasConsented, startGpsWatcher, stopGpsWatcher, requestWakeLock, releaseWakeLock]);

  // Handle Driver Authentication
  const handleLogin = async (e) => {
    e.preventDefault();
    if (!busIdentifier || !driverCode) {
      setLoginError('Please enter both bus number and driver code');
      return;
    }

    setLoginLoading(true);
    setLoginError('');

    try {
      const res = await fetch(`${API_BASE}/api/driver/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          busIdentifier: busIdentifier.trim(),
          driverCode: driverCode.trim()
        })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Authentication failed');
      }

      setToken(data.token);
      setBus(data.bus);
      localStorage.setItem('driverToken', data.token);
      localStorage.setItem('driverBus', JSON.stringify(data.bus));
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoginLoading(false);
    }
  };

  // Handle Logout
  const handleLogout = (message = '') => {
    stopGpsWatcher();
    releaseWakeLock();
    clearQueue();
    localStorage.removeItem('driverToken');
    localStorage.removeItem('driverBus');
    setToken('');
    setBus(null);
    setActiveTrip(null);
    if (message) setLoginError(message);
  };

  // Handle Consent Agreement
  const handleAcceptConsent = () => {
    setHasConsented(true);
    localStorage.setItem('driverConsent', 'true');
  };

  // Start Trip
  const handleStartTrip = async () => {
    setTripActionLoading(true);
    setTripError('');
    try {
      const res = await fetch(`${API_BASE}/api/driver/trip/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to start trip');

      setActiveTrip(data.trip);
    } catch (err) {
      setTripError(err.message);
    } finally {
      setTripActionLoading(false);
    }
  };

  // End Trip
  const handleEndTrip = async () => {
    setTripActionLoading(true);
    setTripError('');
    try {
      const res = await fetch(`${API_BASE}/api/driver/trip/end`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to end trip');

      // Clean up on successful trip completion
      stopGpsWatcher();
      releaseWakeLock();
      clearQueue();
      setActiveTrip(null);
      setShowEndConfirm(false);
      setSecondsSinceLastSend(null);
      setLastSentTime(null);
    } catch (err) {
      setTripError(err.message);
    } finally {
      setTripActionLoading(false);
    }
  };

  // Accuracy Evaluation Helper
  const getAccuracyBadge = (meters) => {
    if (!meters) return { text: 'Unknown', color: 'bg-gray-100 text-gray-700' };
    if (meters <= 15) return { text: `Good (±${meters}m)`, color: 'bg-green-100 text-green-800 border-green-300' };
    if (meters <= 30) return { text: `Fair (±${meters}m)`, color: 'bg-yellow-100 text-yellow-800 border-yellow-300' };
    return { text: `Weak (±${meters}m)`, color: 'bg-red-100 text-red-800 border-red-300' };
  };

  return (
    <div className="min-h-screen bg-white font-sans text-gray-900 flex flex-col justify-between selection:bg-orange-500 selection:text-white">
      {/* 1. Header with Logo & Brand */}
      <header className="p-4 border-b border-gray-200 bg-white sticky top-0 z-30 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="h-10 w-auto object-contain" />
          <span className="text-xs font-bold uppercase tracking-widest text-orange-600 bg-orange-50 px-2.5 py-1 rounded-md border border-orange-200">
            Driver Unit
          </span>
        </div>

        <div className="flex items-center gap-2">
          <InstallButton variant="header" />
          {token && (
            <button
              onClick={() => handleLogout()}
              className="text-xs font-bold text-gray-500 hover:text-red-600 px-3 py-2 border border-gray-200 rounded-lg min-h-[44px] flex items-center transition-colors"
            >
              Sign Out
            </button>
          )}
        </div>
      </header>

      {/* Security Warning if accessed on non-HTTPS mobile link */}
      {!isSecureOrigin && (
        <div className="bg-yellow-50 border-b border-yellow-300 p-3 text-xs text-yellow-800 font-medium flex items-center gap-2">
          <span>⚠️</span>
          <span>
            <strong>HTTPS Notice:</strong> Mobile GPS requires HTTPS over local networks. Ensure your connection is secure if GPS fails to start.
          </span>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 p-4 max-w-lg mx-auto w-full flex flex-col justify-center">
        {/* SCREEN 1: SIGN IN */}
        {!token && (
          <div className="w-full">
            <div className="mb-6 text-center">
              <h1 className="text-2xl font-bold tracking-tight text-gray-900">Vehicle Sign-In</h1>
              <p className="text-sm text-gray-600 mt-1">Enter your vehicle number and 8-digit driver access code.</p>
            </div>

            {loginError && (
              <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl mb-6 text-sm font-semibold flex items-start gap-2">
                <span className="text-base">⚠️</span>
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label className="block text-sm font-bold text-gray-800 mb-2">Bus Number</label>
                {availableBuses.length > 0 ? (
                  <div className="space-y-2">
                    <select
                      value={busIdentifier}
                      onChange={(e) => setBusIdentifier(e.target.value)}
                      className="w-full h-14 px-4 bg-gray-50 border-2 border-gray-300 rounded-xl text-lg font-bold text-gray-900 focus:bg-white focus:border-orange-500 focus:outline-none"
                    >
                      <option value="">Select Assigned Bus...</option>
                      {availableBuses.map((b) => (
                        <option key={b._id} value={b.busNumber}>
                          {b.busNumber} {b.assignedRoute ? `(${b.assignedRoute.name})` : ''}
                        </option>
                      ))}
                    </select>
                    <div className="text-xs text-gray-500 font-medium">Or type bus registration below:</div>
                    <input
                      type="text"
                      placeholder="e.g. KA-09-F-1234"
                      value={busIdentifier}
                      onChange={(e) => setBusIdentifier(e.target.value.toUpperCase())}
                      className="w-full h-14 px-4 bg-gray-50 border-2 border-gray-300 rounded-xl text-lg font-bold text-gray-900 focus:bg-white focus:border-orange-500 focus:outline-none uppercase"
                    />
                  </div>
                ) : (
                  <input
                    type="text"
                    required
                    placeholder="e.g. KA-09-F-1234"
                    value={busIdentifier}
                    onChange={(e) => setBusIdentifier(e.target.value.toUpperCase())}
                    className="w-full h-14 px-4 bg-gray-50 border-2 border-gray-300 rounded-xl text-lg font-bold text-gray-900 focus:bg-white focus:border-orange-500 focus:outline-none uppercase"
                  />
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-800 mb-2">Driver Access Code</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. K9X2-P7W9"
                  value={driverCode}
                  onChange={(e) => setDriverCode(e.target.value.toUpperCase())}
                  className="w-full h-14 px-4 bg-gray-50 border-2 border-gray-300 rounded-xl text-lg font-bold tracking-widest text-gray-900 focus:bg-white focus:border-orange-500 focus:outline-none text-center uppercase"
                  maxLength={12}
                />
                <p className="text-xs text-gray-500 mt-1.5 font-medium">Provided by the depot dispatcher for your shift.</p>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full h-14 bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-bold text-lg rounded-xl shadow-md transition-transform active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
              >
                {loginLoading ? 'Authenticating...' : 'Sign In to Vehicle'}
              </button>
            </form>
          </div>
        )}

        {/* SCREEN 2: PRIVACY & LOCATION CONSENT */}
        {token && !hasConsented && (
          <div className="w-full bg-white border border-gray-200 p-6 rounded-2xl shadow-sm">
            <div className="w-14 h-14 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center text-2xl mx-auto mb-4">
              🛡️
            </div>
            <h2 className="text-xl font-bold text-center text-gray-900 mb-2">Driver Privacy & GPS Notice</h2>
            <p className="text-xs text-gray-500 text-center mb-6 font-medium">Please review before starting navigation</p>

            <div className="space-y-4 text-sm text-gray-700 mb-8 bg-gray-50 p-4 rounded-xl border border-gray-200">
              <div className="flex gap-3">
                <span className="text-green-600 font-bold">✓</span>
                <p>
                  <strong>Active Trips Only:</strong> Location is only collected and broadcast while your trip is active.
                </p>
              </div>
              <div className="flex gap-3">
                <span className="text-green-600 font-bold">✓</span>
                <p>
                  <strong>Anonymous Position:</strong> Passengers only see the bus number on the map, never your name or identity.
                </p>
              </div>
              <div className="flex gap-3">
                <span className="text-green-600 font-bold">✓</span>
                <p>
                  <strong>Instant Stoppage:</strong> Location recording stops immediately the moment you tap "End Trip".
                </p>
              </div>
            </div>

            <button
              onClick={handleAcceptConsent}
              className="w-full h-14 bg-green-600 hover:bg-green-700 active:bg-green-800 text-white font-bold text-lg rounded-xl shadow-md transition-transform active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
            >
              I Understand & Agree
            </button>
          </div>
        )}

        {/* SCREEN 3: TRIP CONTROLS & STATUS PANEL */}
        {token && hasConsented && (
          <div className="space-y-5">
            {/* Bus & Route Hero Card */}
            <div className="bg-gray-50 border-2 border-gray-200 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Vehicle Assigned</span>
                <span className={`text-xs font-bold px-2.5 py-1 rounded-full border ${isOnline ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                  {isOnline ? '● Online' : '○ Offline'}
                </span>
              </div>
              <div className="text-3xl font-extrabold text-gray-900 tracking-tight mb-1">
                {bus?.busNumber || 'Unknown Bus'}
              </div>
              <div className="text-sm font-semibold text-orange-700 flex items-center gap-1.5">
                <span>📍</span>
                <span>{bus?.assignedRoute?.name || 'Assigned Route Active'}</span>
              </div>
            </div>

            {/* Error Banners */}
            {tripError && (
              <div className="bg-red-50 border border-red-300 text-red-800 p-4 rounded-xl text-sm font-bold flex items-center gap-2">
                <span>⚠️</span>
                <span>{tripError}</span>
              </div>
            )}

            {gpsErrorMsg && (
              <div className="bg-red-50 border border-red-300 text-red-800 p-4 rounded-xl text-sm font-bold flex items-start gap-2">
                <span>⚠️</span>
                <div>
                  <div className="font-bold">Location is off. Turn on GPS to continue</div>
                  <div className="text-xs font-normal mt-0.5">{gpsErrorMsg}</div>
                </div>
              </div>
            )}

            {serverRejectionMsg && (
              <div className="bg-yellow-50 border border-yellow-300 text-yellow-800 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
                <span>⚠️</span>
                <span>{serverRejectionMsg}</span>
              </div>
            )}

            {/* Wake Lock Hint if unsupported */}
            {!wakeLockSupported && activeTrip && (
              <div className="bg-blue-50 border border-blue-200 text-blue-800 p-3 rounded-xl text-xs font-medium">
                💡 <strong>Stay-Awake Note:</strong> Your browser does not support auto-wake. Please keep your screen unlocked while driving.
              </div>
            )}

            {/* ACTION BUTTONS */}
            {!activeTrip ? (
              <div className="pt-2">
                <button
                  onClick={handleStartTrip}
                  disabled={tripActionLoading}
                  className="w-full h-20 bg-green-600 hover:bg-green-700 active:bg-green-800 text-white font-extrabold text-2xl rounded-2xl shadow-lg transition-transform active:scale-98 flex items-center justify-center gap-3 cursor-pointer"
                >
                  {tripActionLoading ? (
                    'Starting Trip...'
                  ) : (
                    <>
                      <span>▶</span> START TRIP
                    </>
                  )}
                </button>
                <p className="text-xs text-center text-gray-500 font-medium mt-3">
                  Tap to begin streaming GPS position to the passenger map.
                </p>
              </div>
            ) : (
              <div className="space-y-4 pt-1">
                {/* Large Speedometer Card */}
                <div className="bg-white border-2 border-orange-500 rounded-2xl p-6 text-center shadow-md relative overflow-hidden">
                  <div className="absolute top-2 right-3 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 bg-green-500 rounded-full animate-ping"></span>
                    <span className="text-[11px] font-bold text-green-700 uppercase">Trip Live</span>
                  </div>

                  <div className="text-6xl font-black text-gray-900 tracking-tighter my-1">
                    {currentCoords?.speed !== null && currentCoords?.speed !== undefined
                      ? currentCoords.speed
                      : '0'}
                  </div>
                  <div className="text-xs font-bold uppercase tracking-widest text-gray-500">Speed (km/h)</div>
                </div>

                {/* Status Grid */}
                <div className="grid grid-cols-2 gap-3">
                  {/* GPS Accuracy */}
                  <div className="bg-gray-50 border border-gray-200 p-3.5 rounded-xl">
                    <div className="text-[11px] font-bold uppercase text-gray-500 mb-1">GPS Accuracy</div>
                    <div className={`text-xs font-bold px-2 py-1 rounded-md border inline-block ${getAccuracyBadge(currentCoords?.accuracy).color}`}>
                      {getAccuracyBadge(currentCoords?.accuracy).text}
                    </div>
                  </div>

                  {/* Last Server Send */}
                  <div className="bg-gray-50 border border-gray-200 p-3.5 rounded-xl">
                    <div className="text-[11px] font-bold uppercase text-gray-500 mb-1">Last Synced</div>
                    <div className="text-xs font-bold text-gray-900">
                      {secondsSinceLastSend !== null ? `${secondsSinceLastSend}s ago` : 'Connecting...'}
                    </div>
                  </div>

                  {/* Queued Pings */}
                  <div className="bg-gray-50 border border-gray-200 p-3.5 rounded-xl">
                    <div className="text-[11px] font-bold uppercase text-gray-500 mb-1">Offline Queue</div>
                    <div className={`text-xs font-bold ${queueCount > 0 ? 'text-orange-600' : 'text-gray-900'}`}>
                      {queueCount > 0 ? `📦 ${queueCount} pending` : 'All synced (0)'}
                    </div>
                  </div>

                  {/* Compass Heading */}
                  <div className="bg-gray-50 border border-gray-200 p-3.5 rounded-xl">
                    <div className="text-[11px] font-bold uppercase text-gray-500 mb-1">Heading</div>
                    <div className="text-xs font-bold text-gray-900">
                      {currentCoords?.heading !== null && currentCoords?.heading !== undefined
                        ? `${currentCoords.heading}°`
                        : 'Calibrating'}
                    </div>
                  </div>
                </div>

                {/* END TRIP / CONFIRMATION BUTTON */}
                {!showEndConfirm ? (
                  <button
                    onClick={() => setShowEndConfirm(true)}
                    className="w-full h-16 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-extrabold text-xl rounded-xl shadow-md transition-transform active:scale-98 flex items-center justify-center gap-2 cursor-pointer mt-4"
                  >
                    <span>⏹</span> END TRIP
                  </button>
                ) : (
                  <div className="bg-red-50 border-2 border-red-300 p-4 rounded-xl space-y-3 mt-4">
                    <div className="text-center">
                      <p className="text-sm font-bold text-red-900">Confirm Trip Completion?</p>
                      <p className="text-xs text-red-700 mt-0.5">The bus will return to automated simulation.</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={handleEndTrip}
                        disabled={tripActionLoading}
                        className="flex-1 h-14 bg-red-600 hover:bg-red-700 text-white font-bold text-base rounded-xl cursor-pointer"
                      >
                        {tripActionLoading ? 'Ending...' : 'Yes, End Trip'}
                      </button>
                      <button
                        onClick={() => setShowEndConfirm(false)}
                        className="flex-1 h-14 bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold text-base rounded-xl cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="p-3 text-center text-[11px] text-gray-600 border-t border-gray-200 bg-white">
        Mysore Yatra Dispatch Network • Telemetry Unit
      </footer>
    </div>
  );
}
