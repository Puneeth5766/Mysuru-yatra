import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import { io } from 'socket.io-client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

import { useLanguage } from '../context/LanguageContext';
import LanguageToggle from '../components/LanguageToggle';
import ServiceAlertsBanner from '../components/ServiceAlertsBanner';
import StopSearchBar from '../components/StopSearchBar';
import NextBusAtStopDrawer from '../components/NextBusAtStopDrawer';
import NetworkErrorState from '../components/NetworkErrorState';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

/**
 * Creates custom SVG bus icons with THREE HONEST LABELS:
 * 1. "Live GPS" (Green indicator: real driver phone pings)
 * 2. "Recorded trip" (Orange/Amber indicator: replay of 1 Sep 2026 real depot trip)
 * 3. "Demo" (Slate/Blue indicator: automated simulation)
 */
const getBusIcon = (busNumber, bearing = 0, liveStatus = 'simulated', source = 'simulated', legType = 'outbound') => {
  const isReplay = source === 'replay' || busNumber.includes('REPLAY');
  const isAssumedReturn = isReplay && (legType === 'assumed-return');
  const isLive = !isReplay && liveStatus === 'live';
  const isSignalLost = !isReplay && liveStatus === 'signal-lost';

  let badgeHtml = '';
  let busFill = '#ea580c';

  if (isReplay) {
    if (isAssumedReturn) {
      busFill = '#d97706';
      badgeHtml = `
        <div style="position: absolute; bottom: -11px; background: #b45309; color: white; border: 1px solid #d97706; border-radius: 9999px; padding: 1px 5px; font-size: 8px; font-weight: 800; letter-spacing: 0.3px; white-space: nowrap; box-shadow: 0 1px 3px rgba(0,0,0,0.3); transform: rotate(-${bearing}deg);">
          🔄 RETURN (ASSUMED)
        </div>
      `;
    } else {
      busFill = '#ea580c';
      badgeHtml = `
        <div style="position: absolute; bottom: -11px; background: #c2410c; color: white; border: 1px solid #ea580c; border-radius: 9999px; padding: 1px 5px; font-size: 8px; font-weight: 800; letter-spacing: 0.3px; white-space: nowrap; box-shadow: 0 1px 3px rgba(0,0,0,0.3); transform: rotate(-${bearing}deg);">
          📼 RECORDED TRIP
        </div>
      `;
    }
  } else if (isLive) {
    busFill = '#16a34a';
    badgeHtml = `
      <div style="position: absolute; bottom: -11px; background: #15803d; color: white; border: 1px solid #16a34a; border-radius: 9999px; padding: 1px 5px; font-size: 8px; font-weight: 800; letter-spacing: 0.3px; white-space: nowrap; box-shadow: 0 1px 3px rgba(0,0,0,0.3); transform: rotate(-${bearing}deg);">
        ● LIVE GPS
      </div>
    `;
  } else if (isSignalLost) {
    busFill = '#9ca3af';
    badgeHtml = `
      <div style="position: absolute; bottom: -11px; background: #b45309; color: white; border: 1px solid #d97706; border-radius: 9999px; padding: 1px 5px; font-size: 8px; font-weight: 800; letter-spacing: 0.3px; white-space: nowrap; box-shadow: 0 1px 3px rgba(0,0,0,0.3); transform: rotate(-${bearing}deg);">
        ⚠️ SIGNAL LOST
      </div>
    `;
  } else {
    busFill = '#0284c7';
    badgeHtml = `
      <div style="position: absolute; bottom: -11px; background: #334155; color: #f8fafc; border: 1px solid #475569; border-radius: 9999px; padding: 1px 5px; font-size: 8px; font-weight: 700; letter-spacing: 0.3px; white-space: nowrap; box-shadow: 0 1px 2px rgba(0,0,0,0.2); transform: rotate(-${bearing}deg);">
        🤖 DEMO
      </div>
    `;
  }

  const iconFilter = isSignalLost
    ? 'filter: grayscale(85%) opacity(0.65) drop-shadow(0px 1px 2px rgba(0,0,0,0.2));'
    : 'filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.3));';

  const svgIcon = `
    <div style="transform: rotate(${bearing}deg); width: 46px; height: 46px; display: flex; align-items: center; justify-content: center; transition: transform 0.6s ease; ${iconFilter}">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="${busFill}" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 16C4 17.1 4.9 18 6 18H7C7 19.66 8.34 21 10 21C11.66 21 13 19.66 13 18H17V15H4V16ZM10 19.5C9.17 19.5 8.5 18.83 8.5 18C8.5 17.17 9.17 16.5 10 16.5C10.83 16.5 11.5 17.17 11.5 18C11.5 18.83 10.83 19.5 10 19.5ZM20 6H17V3L12 3L7 3V6H4C2.9 6 2 6.9 2 8V13C2 14.1 2.9 15 4 15H17.5L22 10.5V8C22 6.9 21.1 6 20 6ZM18.5 13H17V9H20.2L18.5 13ZM15 13H7V8H15V13Z" fill="${busFill}"/>
        <path d="M12 3H17V6H12V3Z" fill="#f97316"/>
        <circle cx="10" cy="18" r="1.5" fill="white"/>
      </svg>
      <div style="position: absolute; top: -11px; background: white; border: 1px solid #d1d5db; border-radius: 4px; padding: 1px 4px; font-size: 9px; font-weight: 800; color: #111827; box-shadow: 0 1px 2px rgba(0,0,0,0.15); white-space: nowrap; transform: rotate(-${bearing}deg);">
        ${busNumber}
      </div>
      ${badgeHtml}
    </div>
  `;

  return L.divIcon({
    className: 'bus-marker-container',
    html: svgIcon,
    iconSize: [46, 46],
    iconAnchor: [23, 23],
  });
};

/**
 * Passenger Location Marker (Blue pulsing circle)
 */
const userLocationIcon = L.divIcon({
  className: 'user-marker-container',
  html: `
    <div style="position: relative; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;">
      <div style="position: absolute; width: 28px; height: 28px; border-radius: 50%; background: rgba(234, 88, 12, 0.35); animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
      <div style="position: relative; width: 14px; height: 14px; border-radius: 50%; background: #ea580c; border: 2.5px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.4);"></div>
    </div>
  `,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function MapController({ flyTarget }) {
  const map = useMap();

  useEffect(() => {
    setTimeout(() => {
      map.invalidateSize();
    }, 150);
  }, [map]);

  useEffect(() => {
    if (flyTarget && flyTarget[0] && flyTarget[1]) {
      map.flyTo(flyTarget, 16, { duration: 1.2 });
    }
  }, [flyTarget, map]);

  return null;
}

export default function PassengerMap() {
  const { language, t, getStopName } = useLanguage();
  const navigate = useNavigate();

  const [routes, setRoutes] = useState([]);
  const [buses, setBuses] = useState({});
  const [selectedRouteId, setSelectedRouteId] = useState('all');
  const [socketConnected, setSocketConnected] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [aboutDataOpen, setAboutDataOpen] = useState(false);
  const [routeEtas, setRouteEtas] = useState({});

  // WP7 Passenger Experience states
  const [passengerLocation, setPassengerLocation] = useState(null);
  const [isLocating, setIsLocating] = useState(false);
  const [selectedStop, setSelectedStop] = useState(null);
  const [flyTarget, setFlyTarget] = useState(null);
  const [locationNotice, setLocationNotice] = useState(null);

  // WP7 PWA Install Prompt State
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);

  // WP9 Server & Network Reliability state
  const [serverError, setServerError] = useState(null);
  const [isRetrying, setIsRetrying] = useState(false);

  // Listen for PWA beforeinstallprompt
  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallBanner(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const handleInstallPWA = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setShowInstallBanner(false);
    }
    setDeferredPrompt(null);
  };

  // Clock ticker for elapsed time
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(timer);
  }, []);

  // Fetch ETAs when a specific route is selected
  useEffect(() => {
    if (selectedRouteId && selectedRouteId !== 'all') {
      fetch(`${API_BASE}/api/public/routes/${selectedRouteId}/etas`)
        .then(res => res.json())
        .then(data => {
          if (data && Array.isArray(data.etas)) {
            const etaMap = {};
            data.etas.forEach(e => {
              etaMap[e.stopId] = e;
            });
            setRouteEtas(etaMap);
          }
        })
        .catch(err => console.error('Error fetching map ETAs:', err));
    } else {
      setRouteEtas({});
    }
  }, [selectedRouteId]);

  // Fetch initial routes and buses with reliability handling (WP9)
  const fetchData = async () => {
    setIsRetrying(true);
    try {
      const [routesRes, busesRes] = await Promise.all([
        fetch(`${API_BASE}/api/public/routes`),
        fetch(`${API_BASE}/api/public/buses`)
      ]);

      if (!routesRes.ok || !busesRes.ok) {
        throw new Error(`Server returned error: Routes (${routesRes.status}), Buses (${busesRes.status})`);
      }

      setRoutes(await routesRes.json());
      const busesData = await busesRes.json();
      const busMap = {};
      busesData.forEach(b => {
        if (b.currentLocation) {
          busMap[b._id] = {
            ...b,
            liveStatus: b.liveStatus || 'simulated',
            source: b.currentLocation?.source || 'simulated'
          };
        }
      });
      setBuses(busMap);
      setServerError(null);
    } catch (err) {
      console.error('Error fetching data:', err);
      setServerError(err.message || 'Unable to connect to transit server');
    } finally {
      setIsRetrying(false);
    }
  };

  useEffect(() => {
    fetchData();

    // Socket.IO Connection
    const socket = io(API_BASE);

    socket.on('connect', () => {
      setSocketConnected(true);
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('connect_error', () => {
      setSocketConnected(false);
    });

    // Real-Time Location Updates
    socket.on('busLocationUpdate', (data) => {
      if (!data || !data.busId) return;

      setBuses(prev => {
        const existingBus = prev[data.busId];
        const updatedBus = {
          ...(existingBus || {}),
          _id: data.busId,
          busNumber: data.busNumber || existingBus?.busNumber || 'BUS',
          assignedRoute: data.route || existingBus?.assignedRoute,
          status: 'active',
          source: data.source || existingBus?.source || 'simulated',
          legType: data.legType || existingBus?.legType || 'outbound',
          isAssumed: data.isAssumed !== undefined ? data.isAssumed : existingBus?.isAssumed,
          liveStatus: data.liveStatus || existingBus?.liveStatus || 'live',
          currentLocation: {
            latitude: data.latitude,
            longitude: data.longitude,
            bearing: data.bearing !== undefined ? data.bearing : (data.heading || 0),
            speed: data.speed !== undefined ? data.speed : existingBus?.currentLocation?.speed,
            source: data.source || existingBus?.currentLocation?.source || 'simulated',
            updatedAt: data.timestamp || new Date()
          }
        };

        return {
          ...prev,
          [data.busId]: updatedBus
        };
      });
    });

    socket.on('busStatusUpdate', (data) => {
      if (!data || !data.busId) return;
      setBuses(prev => {
        const bus = prev[data.busId];
        if (!bus) return prev;
        return {
          ...prev,
          [data.busId]: {
            ...bus,
            liveStatus: data.liveStatus
          }
        };
      });
    });

    return () => socket.disconnect();
  }, []);

  // Stale pings check (>60s)
  useEffect(() => {
    const staleChecker = setInterval(() => {
      const currentTime = Date.now();
      setBuses(prev => {
        let changed = false;
        const next = { ...prev };

        for (const [id, b] of Object.entries(next)) {
          if (b.source === 'driver-phone' && b.liveStatus === 'live' && b.currentLocation?.updatedAt) {
            const ageSec = (currentTime - new Date(b.currentLocation.updatedAt).getTime()) / 1000;
            if (ageSec > 60) {
              next[id] = { ...b, liveStatus: 'signal-lost' };
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
    }, 4000);

    return () => clearInterval(staleChecker);
  }, []);

  // WP7 Find Nearest Stop handler using GPS
  const handleFindNearestStop = () => {
    if (!navigator.geolocation) {
      setLocationNotice(language === 'kn' ? 'ಸ್ಥಳ ಗುರುತಿಸುವಿಕೆ ನಿಮ್ಮ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ.' : 'Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    setLocationNotice(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude
        };
        setPassengerLocation(coords);

        try {
          const res = await fetch(`${API_BASE}/api/public/stops/nearest?latitude=${coords.latitude}&longitude=${coords.longitude}&limit=5`);
          if (res.ok) {
            const data = await res.json();
            if (data.nearestStops && data.nearestStops.length > 0) {
              const nearest = data.nearestStops[0];
              setSelectedStop(nearest);
              setFlyTarget([nearest.location.latitude, nearest.location.longitude]);
              setLocationNotice(`${t('nearest_stop_found')}: ${getStopName(nearest)} (${nearest.distanceMeters}m)`);
            }
          }
        } catch (err) {
          console.error('Error finding nearest stop:', err);
        } finally {
          setIsLocating(false);
        }
      },
      (err) => {
        console.warn('Geolocation error:', err);
        setIsLocating(false);
        // Fallback for desktop/denied permission: center on City Bus Stand
        setLocationNotice(language === 'kn'
          ? 'ಸ್ಥಳ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಸಿಟಿ ಬಸ್ ನಿಲ್ದಾಣವನ್ನು ಆಯ್ದುಕೊಳ್ಳಲಾಗಿದೆ.'
          : 'Location permission denied. Defaulting to City Bus Stand.');
        setFlyTarget([12.3086, 76.6531]);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSelectSearchStop = (stop) => {
    setSelectedStop(stop);
    if (stop.location?.latitude && stop.location?.longitude) {
      setFlyTarget([stop.location.latitude, stop.location.longitude]);
    }
  };

  const filteredRoutes = useMemo(() => {
    if (selectedRouteId === 'all') return routes;
    return routes.filter(r => r._id === selectedRouteId);
  }, [routes, selectedRouteId]);

  const filteredBuses = useMemo(() => {
    const allBuses = Object.values(buses);
    if (selectedRouteId === 'all') return allBuses;
    return allBuses.filter(b => {
      const routeId = b.assignedRoute?._id || b.assignedRoute;
      return routeId === selectedRouteId;
    });
  }, [buses, selectedRouteId]);

  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return 'Unknown';
    const sec = Math.floor((now - new Date(dateStr).getTime()) / 1000);
    if (sec < 5) return 'Just now';
    if (sec < 60) return `${sec}s ago`;
    return `${Math.floor(sec / 60)}m ago`;
  };

  const mysuruCenter = [12.3086, 76.6531]; // Centered at City Bus Stand (CBS)

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-slate-950 font-sans overflow-hidden relative">
      {/* Reconnecting Socket Notification Banner */}
      {!socketConnected && (
        <div className="absolute top-4 right-4 z-[2000] bg-amber-500 text-slate-950 font-bold text-xs px-4 py-2 rounded-full shadow-lg flex items-center gap-2 animate-pulse">
          <span className="w-2 h-2 rounded-full bg-slate-950"></span>
          Reconnecting to live telemetry...
        </div>
      )}

      {/* Location Toast Notification */}
      {locationNotice && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[2500] bg-slate-900/90 text-amber-300 border border-amber-500/40 text-xs px-4 py-2 rounded-xl shadow-xl flex items-center gap-2 backdrop-blur-md animate-in fade-in slide-in-from-top-3">
          <span>📍</span>
          <span>{locationNotice}</span>
          <button onClick={() => setLocationNotice(null)} className="ml-2 text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Desktop Sidebar (Hidden on small mobile screens) */}
      <div className="hidden md:flex w-84 lg:w-92 bg-slate-900 border-r border-slate-800 flex-col z-[1000] shadow-2xl relative text-slate-200">
        <div className="p-5 border-b border-slate-800 bg-slate-950/70 relative">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600"></div>

          <div className="flex items-center justify-between gap-3 mb-4 mt-1 relative z-10">
            <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-44 h-auto object-contain drop-shadow-sm brightness-110" />
            <LanguageToggle />
          </div>

          {/* Quick Action: Find Nearest Stop */}
          <button
            onClick={handleFindNearestStop}
            disabled={isLocating}
            className="w-full mb-3 py-2.5 px-4 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black text-xs sm:text-sm rounded-xl shadow-lg transition-all transform active:scale-98 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <span>{isLocating ? '⏳' : '📍'}</span>
            <span>{isLocating ? t('locating') : t('find_nearest_stop')}</span>
          </button>

          <nav className="flex flex-col gap-2.5 text-xs font-semibold text-slate-300 mt-2 relative z-10">
            <button className="text-amber-400 text-left flex items-center gap-2 cursor-pointer font-bold bg-amber-500/10 px-3 py-2 rounded-lg border border-amber-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span> {t('nav_map')}
            </button>
            <button onClick={() => navigate('/routes')} className="hover:text-amber-400 hover:bg-slate-800 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> {t('nav_routes')}
            </button>
            <button onClick={() => navigate('/book')} className="hover:text-amber-400 hover:bg-slate-800 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> {t('nav_book')}
            </button>
            <button onClick={() => navigate('/my-booking')} className="hover:text-amber-400 hover:bg-slate-800 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> {t('nav_my_booking')}
            </button>
            <button onClick={() => navigate('/validate')} className="text-orange-300 bg-orange-950/40 hover:bg-orange-900/50 border border-orange-500/30 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer text-xs font-bold">
              <span>🎟️</span> {t('nav_validate')}
            </button>
            <button onClick={() => navigate('/admin/login')} className="text-slate-400 hover:text-amber-400 hover:bg-slate-800 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer text-xs font-semibold">
              <span>🛡️</span> {t('nav_operator')}
            </button>
          </nav>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
              {language === 'kn' ? 'ಮಾರ್ಗ ಆಯ್ಕೆಮಾಡಿ' : 'Display Route'}
            </label>
            <select
              className="w-full bg-slate-800 border border-slate-700 text-slate-100 p-2.5 rounded-xl text-xs focus:outline-hidden focus:border-amber-500 cursor-pointer font-medium"
              value={selectedRouteId}
              onChange={(e) => setSelectedRouteId(e.target.value)}
            >
              <option value="all">
                {language === 'kn' ? 'ಎಲ್ಲಾ ಸಕ್ರಿಯ ಮಾರ್ಗಗಳು' : 'All Active Routes'}
              </option>
              {routes.map(r => (
                <option key={r._id} value={r._id}>
                  {r.displayName || r.name} {r.dataSource === 'demo' ? '(Demo)' : '(Real depot GPS)'}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-xs font-semibold text-slate-400 pt-1">
            <span>{language === 'kn' ? 'ಸಂಚಾರದಲ್ಲಿರುವ ಬಸ್‌ಗಳು' : 'Vehicles in Service'}</span>
            <span className="font-mono font-bold text-amber-400 bg-slate-800 px-2 py-0.5 rounded-md border border-slate-700">
              {filteredBuses.length} active
            </span>
          </div>

          {/* Vehicle List */}
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {filteredBuses.map(b => (
              <div
                key={b._id}
                onClick={() => setFlyTarget([b.currentLocation.latitude, b.currentLocation.longitude])}
                className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-750 cursor-pointer transition flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-mono font-bold text-slate-100 flex items-center gap-1.5">
                    <span>🚌</span>
                    <span>{b.busNumber}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate max-w-[170px]">
                    {b.assignedRoute?.displayName || b.assignedRoute?.name || 'Corridor Route'}
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-mono font-bold text-amber-400">{b.currentLocation?.speed || 0} km/h</span>
                  <div className="text-[9px] text-slate-500">{formatTimeAgo(b.currentLocation?.updatedAt)}</div>
                </div>
              </div>
            ))}
          </div>

          {/* PWA Install Banner inside sidebar */}
          {showInstallBanner && deferredPrompt && (
            <div className="p-3.5 bg-gradient-to-br from-amber-950/60 to-orange-950/40 border border-amber-500/30 rounded-xl space-y-2 text-xs">
              <div className="flex items-center gap-2 text-amber-300 font-bold">
                <span>📲</span>
                <span>{t('install_app')}</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-tight">
                {t('install_app_desc')}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={handleInstallPWA}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition cursor-pointer"
                >
                  {t('install_now')}
                </button>
                <button
                  onClick={() => setShowInstallBanner(false)}
                  className="px-2 py-1 text-slate-400 hover:text-white text-xs cursor-pointer"
                >
                  {t('install_later')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Operator & Driver Portal Footer */}
        <div className="p-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-between text-xs shrink-0">
          <button
            onClick={() => navigate('/admin/login')}
            className="flex items-center gap-2 text-slate-300 hover:text-amber-400 font-semibold transition-colors px-2.5 py-1.5 rounded-lg hover:bg-slate-800 border border-slate-800 hover:border-slate-700 cursor-pointer"
            title="Depot Operations / Operator Login"
          >
            <span>🛡️</span>
            <span>{t('nav_operator')}</span>
          </button>
          <button
            onClick={() => navigate('/driver')}
            className="flex items-center gap-1.5 text-slate-400 hover:text-slate-200 font-medium transition-colors px-2 py-1.5 rounded-lg hover:bg-slate-800 text-[11px] cursor-pointer"
            title="Driver GPS Console"
          >
            <span>🚖</span>
            <span>{t('nav_driver')}</span>
          </button>
        </div>
      </div>

      {/* Main Map View Area */}
      <div className="flex-1 flex flex-col h-full relative overflow-hidden">
        {/* Mobile Top Header */}
        <div className="md:hidden bg-slate-900 border-b border-slate-800 p-3 z-30 flex items-center justify-between gap-2 shadow-md">
          <div className="flex items-center gap-2">
            <img src="/Mysuru(1).png" alt="Mysore Yatra" className="h-7 w-auto object-contain brightness-110" />
          </div>
          <div className="flex items-center gap-2">
            <LanguageToggle compact={true} />
            <button
              onClick={handleFindNearestStop}
              disabled={isLocating}
              className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1 shadow-sm cursor-pointer"
            >
              <span>{isLocating ? '⏳' : '📍'}</span>
              <span>{language === 'kn' ? 'ನಿಲ್ದಾಣ' : 'Stop'}</span>
            </button>
            <button
              onClick={() => navigate('/admin/login')}
              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="Operator Login"
            >
              <span>🛡️</span>
              <span className="hidden xs:inline">{language === 'kn' ? 'ನಿರ್ವಾಹಕ' : 'Operator'}</span>
            </button>
          </div>
        </div>

        {/* Top Floating Controls on Map: Search & Service Alerts */}
        <div className="absolute top-14 md:top-4 left-0 right-0 z-20 pointer-events-none px-3 sm:px-6 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 pointer-events-auto">
            <StopSearchBar
              onSelectStop={handleSelectSearchStop}
              passengerLocation={passengerLocation}
              className="flex-1"
            />
            {/* Find nearest stop FAB on desktop */}
            <button
              onClick={handleFindNearestStop}
              disabled={isLocating}
              className="hidden sm:flex items-center gap-2 px-4 py-2 bg-slate-900/90 hover:bg-slate-900 text-amber-400 border border-slate-700/80 rounded-xl shadow-lg backdrop-blur-md text-xs font-bold transition active:scale-95 cursor-pointer shrink-0"
              title={t('find_nearest_stop')}
            >
              <span>{isLocating ? '⏳' : '📍'}</span>
              <span>{isLocating ? t('locating') : t('find_nearest_stop')}</span>
            </button>
          </div>

          {/* Service Alerts Banner */}
          <div className="pointer-events-auto">
            <ServiceAlertsBanner routeId={selectedRouteId !== 'all' ? selectedRouteId : null} />
          </div>

          {/* WP9 Transit Server Error State */}
          {serverError && (
            <div className="pointer-events-auto max-w-xl mx-auto w-full">
              <NetworkErrorState
                compact={true}
                message={serverError}
                onRetry={fetchData}
                isRetrying={isRetrying}
                endpoint={`${API_BASE}/api/public/routes`}
              />
            </div>
          )}
        </div>

        {/* Map Container */}
        <div className="flex-1 w-full h-full relative">
          <MapContainer
            center={mysuruCenter}
            zoom={13}
            scrollWheelZoom={true}
            className="w-full h-full z-10"
            zoomControl={false}
          >
            <TileLayer
              attribution='&copy; <a href="https://carto.com/">CARTO</a>'
              url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
            />

            <MapController flyTarget={flyTarget} />

            {/* Passenger GPS Marker */}
            {passengerLocation && (
              <Marker
                position={[passengerLocation.latitude, passengerLocation.longitude]}
                icon={userLocationIcon}
              >
                <Popup>
                  <div className="text-xs p-1 text-center font-bold text-slate-800">
                    📍 {language === 'kn' ? 'ನೀವು ಇಲ್ಲಿದ್ದೀರಿ' : 'You are here'}
                  </div>
                </Popup>
              </Marker>
            )}

            {/* Route Polylines and Stops */}
            {filteredRoutes.map(route => {
              const isRealDepot = route.dataSource === 'real-depot';
              const lineColor = isRealDepot ? '#ea580c' : '#3b82f6';

              let positions = [];
              if (route.geometry?.coordinates && route.geometry.coordinates.length > 0) {
                positions = route.geometry.coordinates.map(pt => [pt[1], pt[0]]);
              } else if (route.stops && route.stops.length > 0) {
                positions = route.stops.map(s => [
                  s.latitude || s.location?.latitude,
                  s.longitude || s.location?.longitude
                ]);
              }

              return (
                <React.Fragment key={route._id}>
                  {positions.length > 1 && (
                    <Polyline
                      positions={positions}
                      pathOptions={{
                        color: lineColor,
                        weight: isRealDepot ? 5 : 3.5,
                        dashArray: isRealDepot ? null : '6, 6',
                        opacity: isRealDepot ? 0.9 : 0.7
                      }}
                    />
                  )}

                  {/* Stop Markers */}
                  {(route.stops || []).map(stop => {
                    const lat = stop.latitude || stop.location?.latitude;
                    const lon = stop.longitude || stop.location?.longitude;
                    if (!lat || !lon) return null;

                    const isSelected = selectedStop && (selectedStop.id === stop.id || selectedStop._id === stop._id);

                    const stopIcon = L.divIcon({
                      className: 'stop-marker',
                      html: `
                        <div style="width: ${isSelected ? '16px' : '11px'}; height: ${isSelected ? '16px' : '11px'}; background: ${isSelected ? '#f59e0b' : (isRealDepot ? '#ea580c' : '#0284c7')}; border: 2.5px solid white; border-radius: 50%; box-shadow: 0 1px 4px rgba(0,0,0,0.4); transform: translate(-50%, -50%); transition: all 0.2s;"></div>
                      `,
                      iconSize: [16, 16],
                      iconAnchor: [8, 8]
                    });

                    return (
                      <Marker
                        key={stop.id || stop._id}
                        position={[lat, lon]}
                        icon={stopIcon}
                        eventHandlers={{
                          click: () => {
                            setSelectedStop({
                              id: stop.id || stop._id,
                              name: stop.name,
                              nameKannada: stop.nameKannada,
                              location: { latitude: lat, longitude: lon },
                              route: route
                            });
                          }
                        }}
                      >
                        <Popup>
                          <div className="p-1 min-w-[190px] text-xs">
                            <strong className="block text-sm text-slate-900 font-bold">
                              {getStopName(stop)}
                            </strong>
                            {language === 'kn' && stop.name !== getStopName(stop) && (
                              <div className="text-[11px] text-slate-500 font-medium">{stop.name}</div>
                            )}
                            <div className="text-[11px] text-slate-500 mt-1">
                              {route.displayName || route.name}
                            </div>
                            <button
                              onClick={() => {
                                setSelectedStop({
                                  id: stop.id || stop._id,
                                  name: stop.name,
                                  nameKannada: stop.nameKannada,
                                  location: { latitude: lat, longitude: lon },
                                  route: route
                                });
                              }}
                              className="mt-2.5 w-full py-1.5 px-2 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded-lg text-xs transition cursor-pointer flex items-center justify-center gap-1"
                            >
                              <span>🚏</span>
                              <span>{t('next_bus_at_stop')}</span>
                            </button>
                          </div>
                        </Popup>
                      </Marker>
                    );
                  })}
                </React.Fragment>
              );
            })}

            {/* Bus Markers */}
            {filteredBuses.map(bus => {
              const isReplay = bus.source === 'replay' || bus.currentLocation?.source === 'replay' || bus.busNumber.includes('REPLAY');
              const isAssumedReturn = isReplay && (bus.legType === 'assumed-return' || bus.isAssumed);
              const isLive = !isReplay && bus.liveStatus === 'live';
              const isSignalLost = !isReplay && bus.liveStatus === 'signal-lost';

              return (
                <Marker
                  key={bus._id}
                  position={[bus.currentLocation.latitude, bus.currentLocation.longitude]}
                  icon={getBusIcon(
                    bus.busNumber,
                    bus.currentLocation.bearing,
                    bus.liveStatus,
                    bus.source || bus.currentLocation?.source,
                    bus.legType
                  )}
                >
                  <Popup>
                    <div className="p-1 min-w-[200px] text-xs">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <strong className="text-sm font-mono font-bold text-slate-900">{bus.busNumber}</strong>
                        {isReplay ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-orange-100 text-orange-900 rounded-full">
                            📼 Recorded
                          </span>
                        ) : isLive ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-green-100 text-green-800 rounded-full">
                            ● Live GPS
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full">
                            🤖 Demo
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-amber-600 font-bold mb-1">
                        {bus.assignedRoute?.displayName || bus.assignedRoute?.name || 'Corridor'}
                      </div>

                      <div className="text-[11px] text-slate-600 pt-1.5 border-t border-slate-200">
                        Speed: <strong className="text-slate-900">{bus.currentLocation?.speed || 0} km/h</strong>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>

          {/* Map Legend (Bottom Right on Desktop) */}
          <div className="hidden sm:block absolute bottom-6 right-6 z-[1000] bg-slate-900/90 backdrop-blur-md border border-slate-750 rounded-xl p-3 shadow-xl max-w-xs text-xs space-y-1.5 text-slate-300">
            <div className="flex items-center justify-between font-bold text-white border-b border-slate-750 pb-1">
              <span>Map Legend</span>
              <button
                onClick={() => setAboutDataOpen(true)}
                className="text-[11px] text-amber-400 hover:underline cursor-pointer"
              >
                ℹ️ About data
              </button>
            </div>
            <div className="space-y-1 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-green-500"></span>
                <span><strong>Live GPS</strong>: Driver phone</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-600"></span>
                <span><strong>Recorded trip</strong>: 1 Sep 2026 depot trip</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500"></span>
                <span><strong>Demo bus</strong>: Simulated schedule</span>
              </div>
            </div>
          </div>
        </div>

        {/* WP7: Next Bus At My Stop Drawer */}
        {selectedStop && (
          <NextBusAtStopDrawer
            stop={selectedStop}
            onClose={() => setSelectedStop(null)}
            passengerLocation={passengerLocation}
          />
        )}

        {/* Mobile Bottom Navigation Bar (< md) */}
        <div className="md:hidden bg-slate-900 border-t border-slate-800 p-2 z-30 flex items-center justify-around text-[11px] font-semibold text-slate-400">
          <button className="flex flex-col items-center text-amber-400">
            <span className="text-base">🗺️</span>
            <span>{t('nav_map')}</span>
          </button>
          <button onClick={() => navigate('/routes')} className="flex flex-col items-center hover:text-white">
            <span className="text-base">🛣️</span>
            <span>{t('nav_routes')}</span>
          </button>
          <button onClick={() => navigate('/book')} className="flex flex-col items-center hover:text-white">
            <span className="text-base">🎟️</span>
            <span>{t('nav_book')}</span>
          </button>
          <button onClick={() => navigate('/my-booking')} className="flex flex-col items-center hover:text-white">
            <span className="text-base">🎫</span>
            <span>{t('nav_my_booking')}</span>
          </button>
          <button onClick={() => navigate('/validate')} className="flex flex-col items-center hover:text-white">
            <span className="text-base">⚡</span>
            <span>{t('nav_validate')}</span>
          </button>
        </div>

        {/* About Data Research Modal */}
        {aboutDataOpen && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-[3000] p-4">
            <div className="bg-slate-900 border border-slate-750 text-slate-200 rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-750 pb-3">
                <h3 className="font-bold text-white text-base flex items-center gap-2">
                  <span>📊</span> About Mysore Yatra Data
                </h3>
                <button onClick={() => setAboutDataOpen(false)} className="text-slate-400 hover:text-white">✕</button>
              </div>

              <div className="text-xs space-y-3 leading-relaxed max-h-[65vh] overflow-y-auto">
                <div className="bg-amber-950/30 p-3.5 rounded-xl border border-amber-500/30 space-y-1.5">
                  <strong className="text-amber-300 block font-bold">
                    WP4 & WP7 Passenger Experience & Calibrated Adaptive ETA:
                  </strong>
                  <p className="text-slate-300">
                    Municipal depot logs show that delays come from stop dwell times and intersection halts, not slow driving. Mysore buses maintain 28–31 km/h moving velocity. The ETA engine uses calibrated segments and adapts live with measured speed.
                  </p>
                  <p className="text-[11px] text-amber-400">
                    Bilingual support in Kannada (ಕನ್ನಡ) & English allows local Mysuru commuters to easily navigate corridors, discover nearest stops, and inspect live arrival countdowns.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setAboutDataOpen(false)}
                className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
