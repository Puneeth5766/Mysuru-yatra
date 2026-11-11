import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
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
import InstallButton from '../components/InstallButton';
import NetworkErrorState from '../components/NetworkErrorState';
import {
  MYSURU_VERIFIED_STOPS,
  smoothRouteCoordinates,
  getRouteColor,
  enrichRouteWithStops
} from '../utils/mysuruTransitData';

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
 * Passenger Location Marker (Pulsing orange-amber circle)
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

/**
 * Prominent Searched Bus Stand Pin Marker with animated halo and label
 */
const createSearchedStopIcon = (displayName) => L.divIcon({
  className: 'searched-stop-marker-container',
  html: `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; transform: translate(-50%, -100%);">
      <div style="background: #0f172a; color: #fbbf24; border: 1.5px solid #d97706; padding: 2px 7px; border-radius: 6px; font-size: 10px; font-weight: 800; white-space: nowrap; box-shadow: 0 2px 8px rgba(0,0,0,0.35); margin-bottom: 2px; display: flex; align-items: center; gap: 4px;">
        <span>🚏</span>
        <span>${displayName}</span>
      </div>
      <div style="position: relative; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;">
        <div style="position: absolute; width: 32px; height: 32px; border-radius: 50%; background: rgba(234, 88, 12, 0.45); animation: ping 1.3s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
        <div style="position: relative; width: 22px; height: 22px; border-radius: 50%; background: #ea580c; border: 2.5px solid #ffffff; display: flex; align-items: center; justify-content: center; box-shadow: 0 3px 8px rgba(0,0,0,0.45); color: white; font-size: 11px; font-weight: bold;">
          ●
        </div>
      </div>
      <div style="width: 2px; height: 5px; background: #ea580c;"></div>
    </div>
  `,
  iconSize: [32, 44],
  iconAnchor: [16, 44],
});

/**
 * Lightweight, optimized stop markers
 */
const createStopIcon = (isSelected, isTerminal, color = '#ea580c', seqNum = null) => {
  const size = isSelected ? 16 : (isTerminal ? 13 : 10);
  const bg = isSelected ? '#f59e0b' : color;
  const border = isSelected ? '2px solid #ffffff' : '1.5px solid #ffffff';
  const shadow = isSelected
    ? '0 0 0 3px rgba(245, 158, 11, 0.4), 0 2px 5px rgba(0,0,0,0.35)'
    : '0 1px 3px rgba(0,0,0,0.3)';

  const innerContent = seqNum !== null
    ? `<span style="font-size: 8px; font-weight: 800; color: white;">${seqNum}</span>`
    : '';

  return L.divIcon({
    className: 'stop-marker-optimized',
    html: `
      <div style="
        width: ${size}px;
        height: ${size}px;
        background: ${bg};
        border: ${border};
        border-radius: ${isTerminal && !seqNum ? '4px' : '50%'};
        box-shadow: ${shadow};
        display: flex;
        align-items: center;
        justify-content: center;
        transform: translate(-50%, -50%);
      ">
        ${innerContent}
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
};

function MapController({ flyTarget }) {
  const map = useMap();

  useEffect(() => {
    // Invalidate map size multiple times to ensure full render even if flex layout reflows
    const t1 = setTimeout(() => map.invalidateSize(), 100);
    const t2 = setTimeout(() => map.invalidateSize(), 350);
    const t3 = setTimeout(() => map.invalidateSize(), 800);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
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

  // Legend visibility & position state (slidable to left & minimizable)
  const [legendMinimized, setLegendMinimized] = useState(false);
  const [legendClosed, setLegendClosed] = useState(false);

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

  // Stop Proximity Alerts State (Leave Now / Approaching Stop)
  const socketRef = useRef(null);
  const wakeLockRef = useRef(null);
  const [watchingState, setWatchingState] = useState({
    active: false,
    busId: null,
    busNumber: null,
    routeId: null,
    routeName: null,
    stopId: null,
    stopName: null,
    stopNameKannada: null,
    remainingMeters: null,
    isOffRoute: false,
    stage: 'idle',
    lastPingTime: null,
    busSource: 'live'
  });
  const [watchModalBus, setWatchModalBus] = useState(null);
  const [selectedWatchStopId, setSelectedWatchStopId] = useState('');
  const [approachingBanner, setApproachingBanner] = useState(null);
  const [leaveNowBanner, setLeaveNowBanner] = useState(null);

  // Anonymous passenger client ID (no login, no personal data stored)
  const getAnonymousClientId = useCallback(() => {
    let id = sessionStorage.getItem('mysuru_anon_client_id');
    if (!id) {
      id = `anon_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      sessionStorage.setItem('mysuru_anon_client_id', id);
    }
    return id;
  }, []);

  // Screen Wake Lock to prevent display from sleeping while watching stop
  const requestWakeLock = useCallback(async () => {
    if ('wakeLock' in navigator) {
      try {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      } catch (err) {
        console.warn('Wake Lock request ignored:', err);
      }
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      try {
        wakeLockRef.current.release();
      } catch (e) {}
      wakeLockRef.current = null;
    }
  }, []);

  // Web Audio API chimes (soft approaching chime vs. urgent high-contrast leave-now chime)
  const playAlertChime = useCallback((type = 'leave_now') => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const nowTime = ctx.currentTime;

      if (type === 'approaching') {
        // Soft dual-tone chime (587Hz -> 880Hz)
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.12, nowTime);
        gain.gain.exponentialRampToValueAtTime(0.001, nowTime + 0.55);
        osc1.frequency.setValueAtTime(587.33, nowTime);
        osc2.frequency.setValueAtTime(880, nowTime + 0.18);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start(nowTime);
        osc1.stop(nowTime + 0.18);
        osc2.start(nowTime + 0.18);
        osc2.stop(nowTime + 0.55);
      } else {
        // Urgent 3-pulse attention chime (880Hz -> 1046Hz -> 1318Hz)
        [0, 0.22, 0.44].forEach((offset, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          const freqs = [880, 1046.5, 1318.5];
          osc.frequency.setValueAtTime(freqs[idx] || 1000, nowTime + offset);
          gain.gain.setValueAtTime(0.28, nowTime + offset);
          gain.gain.exponentialRampToValueAtTime(0.001, nowTime + offset + 0.18);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(nowTime + offset);
          osc.stop(nowTime + offset + 0.2);
        });
      }
    } catch (err) {
      console.warn('Audio chime playback blocked or unsupported:', err);
    }
  }, []);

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

  // Clock ticker for elapsed time (throttled to 4s)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 4000);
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

      const routesData = await routesRes.json();
      setRoutes(routesData);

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
    socketRef.current = socket;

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

      // Update watching lastPingTime if watching this bus
      setWatchingState(prev => {
        if (prev.active && String(prev.busId) === String(data.busId)) {
          return { ...prev, lastPingTime: Date.now() };
        }
        return prev;
      });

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

      // Update watching lastPingTime if watching this bus
      setWatchingState(prev => {
        if (prev.active && String(prev.busId) === String(data.busId)) {
          return { ...prev, lastPingTime: Date.now() };
        }
        return prev;
      });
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

    // Passenger Stop-Proximity Alert listeners
    socket.on('passenger:watch_started', (data) => {
      console.log('[StopAlert] Watch confirmed by server:', data);
    });

    socket.on('passenger:watch_progress', (data) => {
      setWatchingState(prev => {
        if (!prev.active || String(prev.stopId) !== String(data.stopId)) return prev;
        return {
          ...prev,
          remainingMeters: data.remainingMeters,
          isOffRoute: data.isOffRoute,
          stage: data.stage || prev.stage,
          busSource: data.busSource || prev.busSource,
          lastPingTime: Date.now()
        };
      });
    });

    socket.on('passenger:stop_approaching', (data) => {
      playAlertChime('approaching');
      setApproachingBanner({
        busId: data.busId,
        busNumber: data.busNumber,
        stopName: data.stopName,
        stopNameKannada: data.stopNameKannada,
        remainingMeters: data.remainingMeters,
        message: data.message
      });
      setWatchingState(prev => ({
        ...prev,
        stage: 'approaching',
        remainingMeters: data.remainingMeters,
        lastPingTime: Date.now()
      }));
    });

    socket.on('passenger:stop_leave_now', (data) => {
      playAlertChime('leave_now');
      if (navigator.vibrate) {
        try {
          navigator.vibrate([300, 150, 300, 150, 450]);
        } catch (e) {}
      }
      setLeaveNowBanner({
        busId: data.busId,
        busNumber: data.busNumber,
        stopName: data.stopName,
        stopNameKannada: data.stopNameKannada,
        remainingMeters: data.remainingMeters,
        isJumped: data.isJumped,
        message: data.message
      });
      setWatchingState(prev => ({
        ...prev,
        stage: 'leave_now',
        remainingMeters: data.remainingMeters,
        isJumped: data.isJumped,
        lastPingTime: Date.now()
      }));
    });

    socket.on('passenger:stop_passed', (data) => {
      setLeaveNowBanner(null);
      setApproachingBanner(null);
      releaseWakeLock();
      setWatchingState({ active: false });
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
    }, 5000);

    return () => clearInterval(staleChecker);
  }, []);

  // WP7 Find Nearest Stop handler using GPS
  // Stop Proximity Watch Handlers
  const handleOpenWatchModal = (bus) => {
    setWatchModalBus(bus);
    const targetRoute = routes.find(r => String(r._id) === String(bus.assignedRoute?._id || bus.assignedRoute || bus.routeId || bus.route?._id || bus.route)) || bus.assignedRoute;
    const availableStops = (targetRoute?.stops || []).slice().sort((a, b) => (a.chainage || 0) - (b.chainage || 0));
    if (availableStops.length > 0) {
      setSelectedWatchStopId(String(availableStops[0]._id || availableStops[0].id));
    } else {
      setSelectedWatchStopId('');
    }
  };

  const handleStartWatching = async () => {
    if (!watchModalBus || !selectedWatchStopId) return;

    // User gesture unlocks audio context
    playAlertChime('approaching');

    // Keep screen awake while watching stop
    await requestWakeLock();

    const targetRoute = routes.find(r => String(r._id) === String(watchModalBus.assignedRoute?._id || watchModalBus.assignedRoute || watchModalBus.routeId || watchModalBus.route?._id || watchModalBus.route)) || watchModalBus.assignedRoute;
    const availableStops = (targetRoute?.stops || []).slice().sort((a, b) => (a.chainage || 0) - (b.chainage || 0));
    const chosenStop = availableStops.find(s => String(s._id || s.id) === String(selectedWatchStopId)) || availableStops[0];

    if (!chosenStop) return;

    const clientId = getAnonymousClientId();

    if (socketRef.current) {
      socketRef.current.emit('passenger:watch_stop', {
        clientId,
        busId: watchModalBus._id,
        routeId: targetRoute?._id || targetRoute?.id,
        stopId: chosenStop._id || chosenStop.id,
        stopName: chosenStop.name,
        stopNameKannada: chosenStop.nameKannada,
        stopChainage: chosenStop.chainage,
        routeVertices: targetRoute?.geometry?.vertices
      });
    }

    setWatchingState({
      active: true,
      busId: watchModalBus._id,
      busNumber: watchModalBus.busNumber,
      routeId: targetRoute?._id,
      routeName: targetRoute?.displayName || targetRoute?.name || 'Corridor',
      stopId: chosenStop._id || chosenStop.id,
      stopName: chosenStop.name,
      stopNameKannada: chosenStop.nameKannada,
      remainingMeters: null,
      isOffRoute: false,
      stage: 'idle',
      lastPingTime: Date.now(),
      busSource: watchModalBus.source || watchModalBus.currentLocation?.source || 'live'
    });

    setWatchModalBus(null);
  };

  const handleStopWatching = () => {
    if (socketRef.current && watchingState.stopId) {
      socketRef.current.emit('passenger:unwatch_stop', {
        clientId: getAnonymousClientId(),
        stopId: watchingState.stopId
      });
    }
    releaseWakeLock();
    setWatchingState({ active: false });
    setApproachingBanner(null);
    setLeaveNowBanner(null);
  };

  const isWatchingStale = watchingState.active && watchingState.lastPingTime && (now - watchingState.lastPingTime > 30000);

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
        setLocationNotice(language === 'kn'
          ? 'ಸ್ಥಳ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ನಗರ ಬಸ್ ನಿಲ್ದಾಣವನ್ನು ಆಯ್ದುಕೊಳ್ಳಲಾಗಿದೆ.'
          : 'Location permission denied. Defaulting to City Bus Station (CBS).');
        setFlyTarget([12.3052, 76.6551]);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSelectSearchStop = (stop) => {
    setSelectedStop(stop);
    const lat = stop.location?.latitude || stop.latitude;
    const lon = stop.location?.longitude || stop.longitude;
    if (lat && lon) {
      setFlyTarget([lat, lon]);
    }
  };

  // Enriched routes with proper stops from verified Mysuru dataset so no stops are missing
  const enrichedRoutes = useMemo(() => {
    return routes.map(r => enrichRouteWithStops(r, MYSURU_VERIFIED_STOPS));
  }, [routes]);

  const filteredRoutes = useMemo(() => {
    if (selectedRouteId === 'all') return enrichedRoutes;
    return enrichedRoutes.filter(r => r._id === selectedRouteId);
  }, [enrichedRoutes, selectedRouteId]);

  const filteredBuses = useMemo(() => {
    const allBuses = Object.values(buses);
    if (selectedRouteId === 'all') return allBuses;
    return allBuses.filter(b => {
      const routeId = b.assignedRoute?._id || b.assignedRoute;
      return routeId === selectedRouteId;
    });
  }, [buses, selectedRouteId]);

  // Compute smooth polyline coordinates for all rendered routes with Chaikin algorithm
  const renderedRoutePolylines = useMemo(() => {
    return filteredRoutes.map((route, routeIdx) => {
      const isSelected = selectedRouteId === route._id;
      const isRealDepot = route.dataSource === 'real-depot';
      const baseColor = getRouteColor(routeIdx, isRealDepot);

      let rawCoords = [];
      if (route.geometry?.coordinates && route.geometry.coordinates.length > 0) {
        rawCoords = route.geometry.coordinates.map(pt => [pt[1], pt[0]]);
      } else if (route.stops && route.stops.length > 0) {
        rawCoords = route.stops
          .map(s => [s.latitude || s.location?.latitude, s.longitude || s.location?.longitude])
          .filter(pt => pt[0] && pt[1]);
      }

      if (rawCoords.length < 2) return null;

      // Apply smoothing to transform clunky straight lines into curved corridors
      const smoothedCoords = smoothRouteCoordinates(rawCoords, 2);

      return {
        id: route._id,
        name: route.displayName || route.name,
        color: baseColor,
        isRealDepot,
        isSelected,
        coords: smoothedCoords
      };
    }).filter(Boolean);
  }, [filteredRoutes, selectedRouteId]);

  // Unified, deduplicated stops to render cleanly without DOM marker bloat
  const stopsToRender = useMemo(() => {
    // If a specific route is selected, render all stops of that route with sequence numbers
    if (selectedRouteId !== 'all') {
      const activeRoute = enrichedRoutes.find(r => r._id === selectedRouteId);
      if (activeRoute && activeRoute.stops) {
        return activeRoute.stops.map((s, idx) => {
          const lat = s.latitude || s.location?.latitude;
          const lon = s.longitude || s.location?.longitude;
          return {
            id: s.id || s._id || `${activeRoute._id}_stop_${idx}`,
            _id: s._id || s.id || `${activeRoute._id}_stop_${idx}`,
            name: s.name,
            nameKannada: s.nameKannada,
            location: { latitude: lat, longitude: lon },
            latitude: lat,
            longitude: lon,
            route: activeRoute,
            sequence: idx + 1,
            isTerminus: idx === 0 || idx === activeRoute.stops.length - 1
          };
        }).filter(s => s.latitude && s.longitude);
      }
    }

    // When 'all' is selected: unify and deduplicate all stops across all routes and catalog
    const stopMap = new Map();

    // 1. Gather all stops across all enriched routes
    for (const route of enrichedRoutes) {
      for (let idx = 0; idx < (route.stops || []).length; idx++) {
        const stop = route.stops[idx];
        const lat = stop.latitude || stop.location?.latitude;
        const lon = stop.longitude || stop.location?.longitude;
        if (!lat || !lon) continue;

        const key = `${lat.toFixed(4)}_${lon.toFixed(4)}`;
        if (!stopMap.has(key)) {
          stopMap.set(key, {
            id: stop.id || stop._id || `stop_${key}`,
            _id: stop._id || stop.id || `stop_${key}`,
            name: stop.name,
            nameKannada: stop.nameKannada,
            location: { latitude: lat, longitude: lon },
            latitude: lat,
            longitude: lon,
            isTerminus: idx === 0 || idx === route.stops.length - 1,
            routes: [route],
            route
          });
        } else {
          const existing = stopMap.get(key);
          if (!existing.routes.some(r => r._id === route._id)) {
            existing.routes.push(route);
          }
        }
      }
    }

    // 2. Ensure all verified Mysuru bus stops are included
    for (const vs of MYSURU_VERIFIED_STOPS) {
      const key = `${vs.latitude.toFixed(4)}_${vs.longitude.toFixed(4)}`;
      if (!stopMap.has(key)) {
        stopMap.set(key, {
          id: vs.id,
          _id: vs._id,
          name: vs.name,
          nameKannada: vs.nameKannada,
          location: vs.location,
          latitude: vs.latitude,
          longitude: vs.longitude,
          isTerminus: vs.type === 'terminus',
          routes: []
        });
      }
    }

    return Array.from(stopMap.values());
  }, [enrichedRoutes, selectedRouteId]);

  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return 'Unknown';
    const sec = Math.floor((now - new Date(dateStr).getTime()) / 1000);
    if (sec < 5) return 'Just now';
    if (sec < 60) return `${sec}s ago`;
    return `${Math.floor(sec / 60)}m ago`;
  };

  const mysuruCenter = [12.3052, 76.6551]; // Centered at City Bus Station (CBS)

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-white font-sans overflow-hidden relative text-gray-900">
      {/* Reconnecting Socket Notification Banner */}
      {!socketConnected && (
        <div className="absolute top-4 right-4 z-[2000] bg-amber-500 text-white font-bold text-xs px-4 py-2 rounded-full shadow-lg flex items-center gap-2 animate-pulse">
          <span className="w-2 h-2 rounded-full bg-white"></span>
          Reconnecting to live telemetry...
        </div>
      )}

      {/* Location Toast Notification */}
      {locationNotice && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[2500] bg-white/95 text-amber-900 border border-amber-300 text-xs px-4 py-2 rounded-xl shadow-xl flex items-center gap-2 backdrop-blur-md animate-in fade-in slide-in-from-top-3">
          <span>📍</span>
          <span>{locationNotice}</span>
          <button onClick={() => setLocationNotice(null)} className="ml-2 text-gray-400 hover:text-gray-700 cursor-pointer">✕</button>
        </div>
      )}

      {/* Desktop Sidebar */}
      <div className="hidden md:flex w-84 lg:w-92 bg-white border-r border-orange-200 flex-col z-[1000] shadow-xl relative text-gray-800">
        <div className="p-5 border-b border-orange-200 bg-white/95 relative jali-pattern">
          <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>

          <div className="flex items-center justify-between gap-3 mb-4 mt-1 relative z-10">
            <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-44 h-auto object-contain drop-shadow-xs" />
            <LanguageToggle />
          </div>

          {/* Quick Action: Find Nearest Stop */}
          <button
            onClick={handleFindNearestStop}
            disabled={isLocating}
            className="w-full mb-3 py-2.5 px-4 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md transition-all transform active:scale-98 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <span>{isLocating ? '⏳' : '📍'}</span>
            <span>{isLocating ? t('locating') : t('find_nearest_stop')}</span>
          </button>

          <nav className="flex flex-col gap-1.5 text-xs font-semibold text-gray-700 mt-2 relative z-10">
            <button className="text-orange-600 text-left flex items-center gap-2 cursor-pointer font-bold bg-orange-50 px-3 py-2 rounded-lg border border-orange-200 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-500"></span> {t('nav_map')}
            </button>
            <button onClick={() => navigate('/routes')} className="hover:text-orange-600 hover:bg-orange-50/60 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer text-gray-600">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> {t('nav_routes')}
            </button>
            <button onClick={() => navigate('/book')} className="hover:text-orange-600 hover:bg-orange-50/60 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer text-gray-600">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> {t('nav_book')}
            </button>
            <button onClick={() => navigate('/my-booking')} className="hover:text-orange-600 hover:bg-orange-50/60 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer text-gray-600">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> {t('nav_my_booking')}
            </button>
            <button onClick={() => navigate('/validate')} className="text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer text-xs font-bold">
              <span>🎟️</span> {t('nav_validate')}
            </button>
            <button onClick={() => navigate('/admin/login')} className="text-gray-500 hover:text-orange-600 hover:bg-orange-50/60 text-left flex items-center gap-2 px-3 py-2 rounded-lg transition-colors cursor-pointer text-xs font-semibold">
              <span>🛡️</span> {t('nav_operator')}
            </button>
          </nav>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-4 bg-gray-50/60 jali-pattern">
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
              {language === 'kn' ? 'ಮಾರ್ಗ ಆಯ್ಕೆಮಾಡಿ' : 'Display Route'}
            </label>
            <select
              className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-xl text-xs focus:outline-hidden focus:border-orange-500 focus:ring-1 focus:ring-orange-500 shadow-2xs cursor-pointer font-medium"
              value={selectedRouteId}
              onChange={(e) => setSelectedRouteId(e.target.value)}
            >
              <option value="all">
                {language === 'kn' ? 'ಎಲ್ಲಾ ಸಕ್ರಿಯ ಮಾರ್ಗಗಳು' : 'All Active Routes'}
              </option>
              {enrichedRoutes.map(r => (
                <option key={r._id} value={r._id}>
                  {r.displayName || r.name} ({r.stops?.length || 0} stops)
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-xs font-semibold text-gray-600 pt-1">
            <span>{language === 'kn' ? 'ಸಂಚಾರದಲ್ಲಿರುವ ಬಸ್‌ಗಳು' : 'Vehicles in Service'}</span>
            <span className="font-mono font-bold text-orange-700 bg-orange-50 px-2.5 py-0.5 rounded-md border border-orange-200">
              {filteredBuses.length} active
            </span>
          </div>

          {/* Vehicle List */}
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {filteredBuses.map(b => (
              <div
                key={b._id}
                onClick={() => setFlyTarget([b.currentLocation.latitude, b.currentLocation.longitude])}
                className="p-2.5 rounded-xl bg-white hover:bg-amber-50/50 border border-gray-200 hover:border-orange-300 hover:shadow-xs cursor-pointer transition flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-mono font-bold text-gray-900 flex items-center gap-1.5">
                    <span>🚌</span>
                    <span>{b.busNumber}</span>
                  </div>
                  <div className="text-[10px] text-gray-500 truncate max-w-[170px]">
                    {b.assignedRoute?.displayName || b.assignedRoute?.name || 'Corridor Route'}
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-mono font-bold text-orange-600">{b.currentLocation?.speed || 0} km/h</span>
                  <div className="text-[9px] text-gray-400">{formatTimeAgo(b.currentLocation?.updatedAt)}</div>
                </div>
              </div>
            ))}
          </div>

          {/* In-App PWA Install */}
          <div className="mt-2">
            <InstallButton variant="default" />
          </div>
          {/* PWA Install Banner inside sidebar */}
          {false && (
            <div className="p-3.5 bg-gradient-to-br from-amber-50 to-orange-50 border border-orange-200 rounded-xl space-y-2 text-xs shadow-2xs">
              <div className="flex items-center gap-2 text-orange-800 font-bold">
                <span>📲</span>
                <span>{t('install_app')}</span>
              </div>
              <p className="text-[11px] text-gray-600 leading-tight">
                {t('install_app_desc')}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={handleInstallPWA}
                  className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-lg text-xs transition cursor-pointer shadow-xs"
                >
                  {t('install_now')}
                </button>
                <button
                  onClick={() => setShowInstallBanner(false)}
                  className="px-2 py-1 text-gray-500 hover:text-gray-800 text-xs cursor-pointer"
                >
                  {t('install_later')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Operator & Driver Portal Footer */}
        <div className="p-3 border-t border-orange-200 bg-white flex items-center justify-between text-xs shrink-0">
          <button
            onClick={() => navigate('/admin/login')}
            className="flex items-center gap-2 text-gray-700 hover:text-orange-600 font-semibold transition-colors px-2.5 py-1.5 rounded-lg hover:bg-orange-50 border border-gray-200 hover:border-orange-200 cursor-pointer shadow-2xs"
            title="Depot Operations / Operator Login"
          >
            <span>🛡️</span>
            <span>{t('nav_operator')}</span>
          </button>
          <button
            onClick={() => navigate('/driver')}
            className="flex items-center gap-1.5 text-gray-500 hover:text-gray-800 font-medium transition-colors px-2 py-1.5 rounded-lg hover:bg-gray-100 text-[11px] cursor-pointer"
            title="Driver GPS Console"
          >
            <span>🚖</span>
            <span>{t('nav_driver')}</span>
          </button>
        </div>
      </div>

      {/* Main Map View Area */}
      <div className="flex-1 flex flex-col h-full relative overflow-hidden bg-gray-100">
        {/* Mobile Top Header */}
        <div className="md:hidden bg-white border-b border-orange-200 p-3 z-30 flex items-center justify-between gap-2 shadow-xs relative jali-pattern">
          <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
          <div className="flex items-center gap-2 relative z-10">
            <img src="/Mysuru(1).png" alt="Mysore Yatra" className="h-7 w-auto object-contain" />
          </div>
          <div className="flex items-center gap-2 relative z-10">
            <InstallButton variant="header" />
            <LanguageToggle compact={true} />
            <button
              onClick={handleFindNearestStop}
              disabled={isLocating}
              className="px-2.5 py-1.5 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs rounded-lg flex items-center gap-1 shadow-xs cursor-pointer"
            >
              <span>{isLocating ? '⏳' : '📍'}</span>
              <span>{language === 'kn' ? 'ನಿಲ್ದಾಣ' : 'Stop'}</span>
            </button>
            <button
              onClick={() => navigate('/admin/login')}
              className="px-2 py-1.5 bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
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
            {/* Find nearest stop button on desktop */}
            <button
              onClick={handleFindNearestStop}
              disabled={isLocating}
              className="hidden sm:flex items-center gap-2 px-4 py-2.5 bg-white/95 hover:bg-white text-orange-600 border border-gray-200 hover:border-orange-300 rounded-xl shadow-lg backdrop-blur-md text-xs font-bold transition active:scale-95 cursor-pointer shrink-0"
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

          {/* Transit Server Error State */}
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

        {/* Map Container with Canvas Acceleration for 60 FPS Smoothness */}
        <div className="flex-1 w-full h-full min-h-0 relative">
          <MapContainer
            center={mysuruCenter}
            zoom={13}
            scrollWheelZoom={true}
            preferCanvas={true}
            style={{ height: '100%', width: '100%' }}
            className="w-full h-full z-10"
            zoomControl={false}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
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

            {/* Optimized Smooth Route Polylines */}
            {renderedRoutePolylines.map((rp) => {
              const isSelected = selectedRouteId === rp.id;

              return (
                <React.Fragment key={`route_poly_${rp.id}`}>
                  {/* Outer soft golden halo glow for selected route */}
                  {isSelected && (
                    <Polyline
                      positions={rp.coords}
                      pathOptions={{
                        color: '#fbbf24',
                        weight: 8,
                        opacity: 0.4,
                        lineCap: 'round',
                        lineJoin: 'round',
                        smoothFactor: 1.5
                      }}
                    />
                  )}

                  {/* Primary optimized route line */}
                  <Polyline
                    positions={rp.coords}
                    pathOptions={{
                      color: isSelected ? '#ea580c' : rp.color,
                      weight: isSelected ? 4.5 : (selectedRouteId === 'all' ? 2.5 : 1.5),
                      opacity: isSelected ? 0.95 : (selectedRouteId === 'all' ? 0.65 : 0.2),
                      lineCap: 'round',
                      lineJoin: 'round',
                      smoothFactor: 1.5
                    }}
                  />
                </React.Fragment>
              );
            })}

            {/* Properly Updated Bus Stops Layer */}
            {stopsToRender.map((stop) => {
              const lat = stop.latitude || stop.location?.latitude;
              const lon = stop.longitude || stop.location?.longitude;
              if (!lat || !lon) return null;

              const isSelected = selectedStop && (
                selectedStop.id === stop.id ||
                selectedStop._id === stop._id ||
                selectedStop.name === stop.name
              );

              const seqNumber = selectedRouteId !== 'all' ? stop.sequence : null;
              const stopColor = isSelected ? '#f59e0b' : (stop.isTerminus ? '#ea580c' : '#0284c7');
              const icon = createStopIcon(isSelected, stop.isTerminus, stopColor, seqNumber);

              return (
                <Marker
                  key={`stop_${stop.id || stop._id || stop.name}_${lat}_${lon}`}
                  position={[lat, lon]}
                  icon={icon}
                  eventHandlers={{
                    click: () => {
                      setSelectedStop({
                        id: stop.id || stop._id,
                        _id: stop._id || stop.id,
                        name: stop.name,
                        nameKannada: stop.nameKannada,
                        location: { latitude: lat, longitude: lon },
                        route: stop.route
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
                      {stop.route && (
                        <div className="text-[11px] text-orange-600 font-semibold mt-1">
                          {stop.route.displayName || stop.route.name}
                        </div>
                      )}
                      <button
                        onClick={() => {
                          setSelectedStop({
                            id: stop.id || stop._id,
                            _id: stop._id || stop.id,
                            name: stop.name,
                            nameKannada: stop.nameKannada,
                            location: { latitude: lat, longitude: lon },
                            route: stop.route
                          });
                        }}
                        className="mt-2.5 w-full py-1.5 px-2 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold rounded-lg text-xs transition cursor-pointer flex items-center justify-center gap-1 shadow-xs"
                      >
                        <span>🚏</span>
                        <span>{t('next_bus_at_stop')}</span>
                      </button>
                    </div>
                  </Popup>
                </Marker>
              );
            })}

            {/* Dedicated Searched Bus Stand Pin Marker */}
            {selectedStop && selectedStop.location?.latitude && selectedStop.location?.longitude && (
              <Marker
                position={[selectedStop.location.latitude, selectedStop.location.longitude]}
                icon={createSearchedStopIcon(getStopName(selectedStop))}
                zIndexOffset={1000}
              >
                <Popup autoPan={false}>
                  <div className="p-1 min-w-[200px] text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-sm text-slate-900">
                      <span>🚏</span>
                      <span>{getStopName(selectedStop)}</span>
                    </div>
                    {language === 'kn' && selectedStop.name !== getStopName(selectedStop) && (
                      <div className="text-[11px] text-slate-500 font-medium mt-0.5">{selectedStop.name}</div>
                    )}
                    <div className="text-[11px] text-orange-600 font-semibold mt-1">
                      {selectedStop.route?.displayName || selectedStop.route?.name || 'Mysuru Transit Network'}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      GPS: {selectedStop.location.latitude.toFixed(4)}, {selectedStop.location.longitude.toFixed(4)}
                    </div>
                  </div>
                </Popup>
              </Marker>
            )}

            {/* Bus Markers */}
            {filteredBuses.map(bus => {
              const isReplay = bus.source === 'replay' || bus.currentLocation?.source === 'replay' || bus.busNumber.includes('REPLAY');
              const isLive = !isReplay && bus.liveStatus === 'live';

              return (
                <Marker
                  key={`bus_${bus._id}`}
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
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-orange-100 text-orange-900 rounded-full border border-orange-200">
                            📼 Recorded
                          </span>
                        ) : isLive ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-green-100 text-green-800 rounded-full border border-green-200">
                            ● Live GPS
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full border border-slate-200">
                            🤖 Demo
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-orange-600 font-bold mb-1">
                        {bus.assignedRoute?.displayName || bus.assignedRoute?.name || 'Corridor'}
                      </div>

                      <div className="text-[11px] text-slate-600 pt-1.5 border-t border-slate-200">
                        Speed: <strong className="text-slate-900">{bus.currentLocation?.speed || 0} km/h</strong>
                      </div>

                      {/* Stop Proximity Watch Action */}
                      <div className="mt-2 pt-2 border-t border-slate-200">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenWatchModal(bus);
                          }}
                          className="w-full py-1.5 px-2 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white rounded-lg font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
                        >
                          <span>🔔</span>
                          <span>{language === 'kn' ? 'ನನ್ನ ನಿಲ್ದಾಣದ ಎಚ್ಚರಿಕೆ' : 'Notify me before my stop'}</span>
                        </button>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>

          {/* Map Legend: Slid to Bottom-Left so it never covers the search drawer */}
          {!legendClosed && (
            <div className="hidden sm:block absolute bottom-6 left-6 z-[1000] transition-all duration-300">
              {legendMinimized ? (
                <button
                  onClick={() => setLegendMinimized(false)}
                  className="bg-white/95 hover:bg-white text-gray-800 border border-gray-200 px-3 py-2 rounded-xl shadow-lg backdrop-blur-md text-xs font-bold flex items-center gap-2 cursor-pointer transition active:scale-95 hover:border-orange-300"
                  title="Expand Map Legend"
                >
                  <span>🗺️</span>
                  <span>{language === 'kn' ? 'ಸೂಚಿ' : 'Map Legend'}</span>
                  <span className="text-orange-600 font-bold">▶</span>
                </button>
              ) : (
                <div className="bg-white/95 backdrop-blur-md border border-gray-200 rounded-xl p-3.5 shadow-xl max-w-xs text-xs space-y-2 text-gray-700 animate-in fade-in slide-in-from-left-4 duration-200">
                  <div className="flex items-center justify-between font-bold text-gray-900 border-b border-gray-100 pb-1.5 gap-2">
                    <span className="flex items-center gap-1.5">
                      <span>🗺️</span>
                      <span>Map Legend</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setAboutDataOpen(true)}
                        className="text-[10px] text-orange-600 hover:text-orange-700 font-semibold hover:underline cursor-pointer"
                      >
                        ℹ️ Info
                      </button>
                      <button
                        onClick={() => setLegendMinimized(true)}
                        className="text-gray-400 hover:text-gray-700 text-xs px-1.5 py-0.5 hover:bg-gray-100 rounded transition cursor-pointer"
                        title="Slide left to collapse"
                      >
                        ◀
                      </button>
                      <button
                        onClick={() => setLegendClosed(true)}
                        className="text-gray-400 hover:text-gray-700 text-xs px-1.5 py-0.5 hover:bg-gray-100 rounded transition cursor-pointer"
                        title="Close legend"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5 text-[11px] pt-0.5">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-green-600 shadow-2xs shrink-0"></span>
                      <span><strong className="text-gray-900">Live GPS</strong>: Driver phone</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-orange-600 shadow-2xs shrink-0"></span>
                      <span><strong className="text-gray-900">Recorded trip</strong>: 1 Sep depot trip</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shadow-2xs shrink-0"></span>
                      <span><strong className="text-gray-900">Demo bus</strong>: Simulated schedule</span>
                    </div>
                    <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
                      <span className="w-2.5 h-2.5 rounded-full bg-orange-500 border border-white shadow-2xs shrink-0"></span>
                      <span><strong className="text-gray-900">Bus Stop</strong>: Click for ETA</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* If legend was closed completely, provide a discrete reopen button on bottom-left */}
          {legendClosed && (
            <button
              onClick={() => { setLegendClosed(false); setLegendMinimized(false); }}
              className="hidden sm:flex absolute bottom-6 left-6 z-[1000] bg-white/90 hover:bg-white text-gray-700 border border-gray-200 p-2 rounded-xl shadow-md text-xs cursor-pointer items-center gap-1.5"
              title="Show Map Legend"
            >
              <span>🗺️</span>
            </button>
          )}
        </div>

        {/* WP7: Next Bus At My Stop Drawer (Opens at bottom-right, cleanly separated from legend) */}
        {selectedStop && (
          <NextBusAtStopDrawer
            stop={selectedStop}
            onClose={() => setSelectedStop(null)}
            passengerLocation={passengerLocation}
          />
        )}

        {/* Mobile Bottom Navigation Bar (< md) */}
        <div className="md:hidden bg-white/98 backdrop-blur-md border-t border-orange-200 p-2 z-30 flex items-center justify-around text-[11px] font-semibold text-gray-500 shadow-lg">
          <button className="flex flex-col items-center text-orange-600 font-bold">
            <span className="text-base">🗺️</span>
            <span>{t('nav_map')}</span>
          </button>
          <button onClick={() => navigate('/routes')} className="flex flex-col items-center hover:text-orange-600">
            <span className="text-base">🛣️</span>
            <span>{t('nav_routes')}</span>
          </button>
          <button onClick={() => navigate('/book')} className="flex flex-col items-center hover:text-orange-600">
            <span className="text-base">🎟️</span>
            <span>{t('nav_book')}</span>
          </button>
          <button onClick={() => navigate('/my-booking')} className="flex flex-col items-center hover:text-orange-600">
            <span className="text-base">🎫</span>
            <span>{t('nav_my_booking')}</span>
          </button>
          <button onClick={() => navigate('/validate')} className="flex flex-col items-center hover:text-orange-600">
            <span className="text-base">⚡</span>
            <span>{t('nav_validate')}</span>
          </button>
        </div>

        {/* WP-Proximity: Persistent Floating Watching Chip */}
        {watchingState.active && (
          <div className="fixed top-16 md:top-20 left-1/2 -translate-x-1/2 z-[1050] w-[92%] max-w-md bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-orange-200 p-3 transition-all">
            {/* Stale position notice */}
            {isWatchingStale && (
              <div className="mb-2 px-2.5 py-1 bg-amber-50 border border-amber-300 rounded-lg text-[11px] text-amber-800 font-medium flex items-center gap-1.5">
                <span>⚠️</span>
                <span>{language === 'kn' ? 'ಲೈವ್ ಜಿಪಿಎಸ್ ಸಿಗ್ನಲ್ ಕಳೆದುಹೋಗಿದೆ, ಎಚ್ಚರಿಕೆ ತಡವಾಗಬಹುದು' : 'Live position lost, alert may be late'}</span>
              </div>
            )}

            {/* Provenance badge if demo/replay */}
            {watchingState.busSource !== 'live' && (
              <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-500 font-semibold">
                <span className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-700">
                  {watchingState.busSource === 'replay' ? '📼 Recorded Demo' : '🤖 Simulated Demo'}
                </span>
                <span className="text-[10px] text-slate-400">Keep app open to alert</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center text-orange-600 font-bold shrink-0 animate-pulse">
                  🔔
                </div>
                <div className="truncate">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {language === 'kn' ? 'ವೀಕ್ಷಿಸಲಾಗುತ್ತಿದೆ' : 'Watching Stop'} • {watchingState.busNumber}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    {language === 'kn' && watchingState.stopNameKannada ? watchingState.stopNameKannada : watchingState.stopName}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <div className="text-xs font-mono font-bold text-orange-600">
                    {watchingState.isOffRoute
                      ? (language === 'kn' ? 'ಮಾರ್ಗದಿಂದ ಹೊರಗೆ' : 'Off-route')
                      : watchingState.remainingMeters !== null
                        ? `${Math.round(watchingState.remainingMeters)} m`
                        : '...'}
                  </div>
                  <div className="text-[9px] text-slate-400 uppercase font-semibold">
                    {language === 'kn' ? 'ಉಳಿದ ದೂರ' : 'remaining'}
                  </div>
                </div>

                <button
                  onClick={handleStopWatching}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                  title={language === 'kn' ? 'ರದ್ದುಮಾಡಿ' : 'Cancel watch'}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Gentle Approaching Banner (~400m before stop) */}
        {approachingBanner && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[1100] w-[94%] max-w-lg bg-amber-500 text-white rounded-2xl shadow-2xl p-4 border-2 border-amber-300">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="text-2xl">⏳</div>
                <div>
                  <div className="text-xs uppercase tracking-wider font-bold text-amber-100">
                    {language === 'kn' ? 'ಶೀಘ್ರದಲ್ಲೇ ಆಗಮಿಸಲಿದೆ' : 'Approaching Stop'}
                  </div>
                  <div className="text-sm font-bold mt-0.5">
                    {approachingBanner.message}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setApproachingBanner(null)}
                className="text-amber-100 hover:text-white font-bold p-1 text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* High-Contrast Leave-Now Urgent Banner (~100m or jump) */}
        {leaveNowBanner && (
          <div className="fixed inset-x-0 bottom-0 z-[1200] p-4 bg-gradient-to-t from-black/85 via-black/50 to-transparent pointer-events-none flex justify-center">
            <div className="pointer-events-auto w-full max-w-xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 text-white rounded-3xl shadow-2xl p-5 border-2 border-amber-300 animate-pulse">
              <div className="flex items-center gap-3.5 mb-3">
                <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center text-3xl shrink-0 shadow-inner">
                  🚨
                </div>
                <div>
                  <div className="text-xs font-black uppercase tracking-widest text-amber-200">
                    {language === 'kn' ? 'ತಕ್ಷಣ ಇಳಿಯಲು ಸಿದ್ಧರಾಗಿ!' : 'LEAVE NOW / GET READY TO GET OFF!'}
                  </div>
                  <h3 className="text-lg md:text-xl font-black leading-tight mt-0.5">
                    {language === 'kn' && leaveNowBanner.stopNameKannada ? leaveNowBanner.stopNameKannada : leaveNowBanner.stopName}
                  </h3>
                  <p className="text-xs text-rose-100 mt-1 font-semibold">
                    {leaveNowBanner.message}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-white/20 flex gap-2">
                <button
                  onClick={handleStopWatching}
                  className="flex-1 py-3 px-4 bg-white text-red-700 hover:bg-amber-50 font-black rounded-xl text-sm shadow-lg active:scale-95 transition-transform flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>🚪</span>
                  <span>{language === 'kn' ? 'ನಾನು ಇಳಿದೆ / ಮುಕ್ತಾಯ' : 'I got off / Dismiss'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Destination Stop Selection Modal */}
        {watchModalBus && (
          <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-xs flex items-center justify-center z-[2500] p-4">
            <div className="bg-white border border-gray-200 text-gray-800 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-orange-500 via-amber-500 to-green-600"></div>
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <h3 className="font-extrabold text-gray-900 text-base flex items-center gap-2">
                    <span>🔔</span>
                    <span>{language === 'kn' ? 'ನಿರ್ಗಮನ ಎಚ್ಚರಿಕೆ ಹೊಂದಿಸಿ' : 'Notify Me Before My Stop'}</span>
                  </h3>
                  <div className="text-xs text-orange-600 font-bold mt-0.5">
                    {watchModalBus.busNumber} • {watchModalBus.assignedRoute?.displayName || watchModalBus.assignedRoute?.name || 'Corridor Route'}
                  </div>
                </div>
                <button onClick={() => setWatchModalBus(null)} className="text-gray-400 hover:text-gray-700 cursor-pointer p-1">✕</button>
              </div>

              {/* Honesty demo banner if not live GPS */}
              {(watchModalBus.source === 'replay' || watchModalBus.source === 'simulated' || watchModalBus.currentLocation?.source === 'replay' || watchModalBus.currentLocation?.source === 'simulated') && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-center gap-2 font-medium">
                  <span className="text-base">🧪</span>
                  <span>
                    {watchModalBus.source === 'replay' ? '📼 Recorded Demo' : '🤖 Simulated Demo'}: You can test proximity alerts directly without a physical phone!
                  </span>
                </div>
              )}

              <div className="space-y-3">
                <label className="block text-xs font-bold text-gray-700">
                  {language === 'kn' ? 'ನಿಮ್ಮ ಗಮ್ಯಸ್ಥಾನ ನಿಲ್ದಾಣವನ್ನು ಆರಿಸಿ:' : 'Select your destination stop:'}
                </label>

                {(() => {
                  const targetRoute = routes.find(r => String(r._id) === String(watchModalBus.assignedRoute?._id || watchModalBus.assignedRoute || watchModalBus.routeId || watchModalBus.route?._id || watchModalBus.route)) || watchModalBus.assignedRoute;
                  const availableStops = (targetRoute?.stops || []).slice().sort((a, b) => (a.chainage || 0) - (b.chainage || 0));

                  if (availableStops.length === 0) {
                    return (
                      <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-500 text-center">
                        {language === 'kn' ? 'ಈ ಮಾರ್ಗಕ್ಕೆ ನಿಲ್ದಾಣಗಳು ಲಭ್ಯವಿಲ್ಲ.' : 'No confirmed stops stored for this route yet.'}
                      </div>
                    );
                  }

                  return (
                    <select
                      value={selectedWatchStopId}
                      onChange={(e) => setSelectedWatchStopId(e.target.value)}
                      className="w-full p-2.5 bg-white border border-gray-300 rounded-xl text-xs font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer"
                    >
                      {availableStops.map((st) => (
                        <option key={st._id || st.id} value={st._id || st.id}>
                          {st.name} {st.nameKannada ? `(${st.nameKannada})` : ''} {st.chainage ? `— ${Math.round(st.chainage)}m` : ''}
                        </option>
                      ))}
                    </select>
                  );
                })()}

                <div className="bg-orange-50/60 p-3 rounded-xl border border-orange-100 text-[11px] text-gray-600 space-y-1">
                  <div className="font-bold text-orange-900 flex items-center gap-1">
                    <span>💡</span>
                    <span>{language === 'kn' ? 'ಇದು ಹೇಗೆ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ?' : 'How this works:'}</span>
                  </div>
                  <div>• <strong>~400m before</strong>: Gentle advance reminder</div>
                  <div>• <strong>~100m before</strong>: High-contrast leave-now alert & chime</div>
                  <div className="text-[10px] text-gray-500 pt-0.5">Keep this tab open while riding (screen wake-lock will prevent display sleep).</div>
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-gray-100">
                <button
                  onClick={() => setWatchModalBus(null)}
                  className="flex-1 py-2 px-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  {language === 'kn' ? 'ರದ್ದು' : 'Cancel'}
                </button>
                <button
                  onClick={handleStartWatching}
                  disabled={!selectedWatchStopId}
                  className="flex-1 py-2 px-3 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition cursor-pointer shadow-sm flex items-center justify-center gap-1.5"
                >
                  <span>🔔</span>
                  <span>{language === 'kn' ? 'ವೀಕ್ಷಣೆ ಪ್ರಾರಂಭಿಸಿ' : 'Start Watching'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* About Data Research Modal */}
        {aboutDataOpen && (
          <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-xs flex items-center justify-center z-[3000] p-4">
            <div className="bg-white border border-gray-200 text-gray-800 rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4 relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h3 className="font-bold text-gray-900 text-base flex items-center gap-2">
                  <span>📊</span> About Mysore Yatra Data
                </h3>
                <button onClick={() => setAboutDataOpen(false)} className="text-gray-400 hover:text-gray-700 cursor-pointer">✕</button>
              </div>

              <div className="text-xs space-y-3 leading-relaxed max-h-[65vh] overflow-y-auto">
                <div className="bg-amber-50/70 p-3.5 rounded-xl border border-amber-200 space-y-1.5">
                  <strong className="text-orange-900 block font-bold">
                    WP4 & WP7 Passenger Experience & Calibrated Adaptive ETA:
                  </strong>
                  <p className="text-gray-700">
                    Municipal depot logs show that delays come from stop dwell times and intersection halts, not slow driving. Mysore buses maintain 28–31 km/h moving velocity. The ETA engine uses calibrated segments and adapts live with measured speed.
                  </p>
                  <p className="text-[11px] text-orange-800 font-medium">
                    Bilingual support in Kannada (ಕನ್ನಡ) & English allows local Mysuru commuters to easily navigate corridors, discover nearest stops, and inspect live arrival countdowns.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setAboutDataOpen(false)}
                className="w-full py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl text-xs transition cursor-pointer shadow-sm"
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
