import React, { useEffect, useState, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import { io } from 'socket.io-client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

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
 * Creates custom SVG bus icons with distinct visual indicators for:
 * 1. Live GPS (vibrant green badge, full opacity)
 * 2. Signal Lost (muted grayscale opacity, amber warning badge)
 * 3. Demo (slate badge indicating automated simulation)
 */
const getBusIcon = (busNumber, bearing = 0, liveStatus = 'simulated') => {
  const isLive = liveStatus === 'live';
  const isSignalLost = liveStatus === 'signal-lost';

  // Badge styling and text
  let badgeHtml = '';
  if (isLive) {
    badgeHtml = `
      <div style="position: absolute; bottom: -10px; background: #15803d; color: white; border: 1px solid #16a34a; border-radius: 9999px; padding: 1px 5px; font-size: 8px; font-weight: 800; letter-spacing: 0.3px; white-space: nowrap; box-shadow: 0 1px 3px rgba(0,0,0,0.3); transform: rotate(-${bearing}deg);">
        ● LIVE GPS
      </div>
    `;
  } else if (isSignalLost) {
    badgeHtml = `
      <div style="position: absolute; bottom: -10px; background: #b45309; color: white; border: 1px solid #d97706; border-radius: 9999px; padding: 1px 5px; font-size: 8px; font-weight: 800; letter-spacing: 0.3px; white-space: nowrap; box-shadow: 0 1px 3px rgba(0,0,0,0.3); transform: rotate(-${bearing}deg);">
        ⚠️ SIGNAL LOST
      </div>
    `;
  } else {
    badgeHtml = `
      <div style="position: absolute; bottom: -10px; background: #334155; color: #f8fafc; border: 1px solid #475569; border-radius: 9999px; padding: 1px 5px; font-size: 8px; font-weight: 700; letter-spacing: 0.3px; white-space: nowrap; box-shadow: 0 1px 2px rgba(0,0,0,0.2); transform: rotate(-${bearing}deg);">
        DEMO
      </div>
    `;
  }

  // Visual filter for signal lost
  const iconFilter = isSignalLost
    ? 'filter: grayscale(85%) opacity(0.65) drop-shadow(0px 1px 2px rgba(0,0,0,0.2));'
    : 'filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.3));';

  const svgIcon = `
    <div style="transform: rotate(${bearing}deg); width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; transition: transform 0.6s ease; ${iconFilter}">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="${isLive ? '#f97316' : '#ea580c'}" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 16C4 17.1 4.9 18 6 18H7C7 19.66 8.34 21 10 21C11.66 21 13 19.66 13 18H17V15H4V16ZM10 19.5C9.17 19.5 8.5 18.83 8.5 18C8.5 17.17 9.17 16.5 10 16.5C10.83 16.5 11.5 17.17 11.5 18C11.5 18.83 10.83 19.5 10 19.5ZM20 6H17V3L12 3L7 3V6H4C2.9 6 2 6.9 2 8V13C2 14.1 2.9 15 4 15H17.5L22 10.5V8C22 6.9 21.1 6 20 6ZM18.5 13H17V9H20.2L18.5 13ZM15 13H7V8H15V13Z" fill="${isLive ? '#16a34a' : (isSignalLost ? '#9ca3af' : '#0284c7')}"/>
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
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
};

function MapUpdater() {
  const map = useMap();
  useEffect(() => {
    setTimeout(() => {
      map.invalidateSize();
    }, 100);
  }, [map]);
  return null;
}

export default function PassengerMap() {
  const [routes, setRoutes] = useState([]);
  const [buses, setBuses] = useState({});
  const [selectedRouteId, setSelectedRouteId] = useState('all');
  const [socketConnected, setSocketConnected] = useState(true);
  const [now, setNow] = useState(Date.now());

  // Clock ticker for elapsed time
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(timer);
  }, []);

  // Fetch initial routes and buses
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [routesRes, busesRes] = await Promise.all([
          fetch(`${API_BASE}/api/public/routes`),
          fetch(`${API_BASE}/api/public/buses`)
        ]);
        
        if (routesRes.ok) setRoutes(await routesRes.json());
        if (busesRes.ok) {
          const busesData = await busesRes.json();
          const busMap = {};
          busesData.forEach(b => {
            if (b.currentLocation) {
              busMap[b._id] = {
                ...b,
                liveStatus: b.liveStatus || 'simulated'
              };
            }
          });
          setBuses(busMap);
        }
      } catch (err) {
        console.error('Error fetching data:', err);
      }
    };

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
      setBuses(prev => {
        const bus = prev[data.busId];
        const updatedBus = {
          ...(bus || {}),
          _id: data.busId,
          busNumber: data.busNumber,
          assignedRoute: data.route,
          status: 'active',
          liveStatus: data.liveStatus || (bus ? bus.liveStatus : 'simulated'),
          currentLocation: {
            latitude: data.latitude,
            longitude: data.longitude,
            bearing: data.bearing || 0,
            speed: data.speed,
            source: data.source || 'simulated',
            updatedAt: data.timestamp || new Date()
          }
        };

        return {
          ...prev,
          [data.busId]: updatedBus
        };
      });
    });

    // Real-Time Bus Status Updates (live, signal-lost, simulated)
    socket.on('busStatusUpdate', (data) => {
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

  // Browser Safety Net: Check for stale live pings (>60s) and flag as signal-lost locally
  useEffect(() => {
    const staleChecker = setInterval(() => {
      const currentTime = Date.now();
      setBuses(prev => {
        let changed = false;
        const next = { ...prev };

        for (const [id, b] of Object.entries(next)) {
          if (b.liveStatus === 'live' && b.currentLocation?.updatedAt) {
            const ageSec = (currentTime - new Date(b.currentLocation.updatedAt).getTime()) / 1000;
            if (ageSec > 60) {
              next[id] = {
                ...b,
                liveStatus: 'signal-lost'
              };
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
    }, 4000);

    return () => clearInterval(staleChecker);
  }, []);

  const filteredRoutes = useMemo(() => {
    if (selectedRouteId === 'all') return routes;
    return routes.filter(r => r._id === selectedRouteId);
  }, [routes, selectedRouteId]);

  const filteredBuses = useMemo(() => {
    const allBuses = Object.values(buses);
    if (selectedRouteId === 'all') return allBuses;
    return allBuses.filter(b => b.assignedRoute && b.assignedRoute._id === selectedRouteId);
  }, [buses, selectedRouteId]);

  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return 'Unknown';
    const sec = Math.floor((now - new Date(dateStr).getTime()) / 1000);
    if (sec < 5) return 'Just now';
    if (sec < 60) return `${sec}s ago`;
    return `${Math.floor(sec / 60)}m ago`;
  };

  const mysuruCenter = [12.2958, 76.6394];

  return (
    <div className="flex h-screen w-full bg-white font-sans overflow-hidden relative">
      {/* Reconnecting Socket Notification Banner */}
      {!socketConnected && (
        <div className="absolute top-4 right-4 z-[2000] bg-amber-500 text-white font-bold text-xs px-4 py-2 rounded-full shadow-lg flex items-center gap-2 animate-pulse">
          <span className="w-2 h-2 rounded-full bg-white"></span>
          Reconnecting to live telemetry...
        </div>
      )}

      {/* Sidebar */}
      <div className="w-80 bg-white border-r border-gray-200 flex flex-col z-[1000] shadow-2xl relative">
        <div className="p-6 border-b border-orange-200 bg-white relative jali-pattern">
          <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
          
          <div className="flex items-center gap-3 mb-5 mt-2 relative z-10">
            <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-48 h-auto object-contain drop-shadow-sm" />
            <div className="hidden">
              <h1 className="text-2xl font-bold text-gray-900 font-royal tracking-wide">Mysore Yatra</h1>
            </div>
          </div>
          
          <nav className="flex flex-col gap-3 text-sm font-semibold text-gray-600 mt-4 relative z-10">
            <button className="text-orange-600 text-left flex items-center gap-2 cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-600"></span> Live Map
            </button>
            <button onClick={() => window.location.href='/routes'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> Route Info
            </button>
            <button onClick={() => window.location.href='/book'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> Tickets
            </button>
            <button onClick={() => window.location.href='/my-booking'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> My Booking
            </button>
          </nav>
        </div>
        
        <div className="p-6 flex-1 overflow-y-auto bg-white">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Display Route</label>
          <select 
            className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md mb-8 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer"
            value={selectedRouteId}
            onChange={(e) => setSelectedRouteId(e.target.value)}
          >
            <option value="all">All Active Routes</option>
            {routes.map(r => (
              <option key={r._id} value={r._id}>{r.name}</option>
            ))}
          </select>

          <label className="block text-sm font-semibold text-gray-700 mb-3">Vehicles in Service</label>
          <div className="space-y-3">
            {filteredBuses.length === 0 ? (
              <div className="text-gray-500 text-sm p-4 bg-gray-50 rounded-md border border-gray-200">
                No active vehicles right now.
              </div>
            ) : (
              filteredBuses.map(b => (
                <div key={b._id} className="p-3 border border-gray-200 rounded-md bg-white hover:border-orange-500 transition-colors">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-gray-900">{b.busNumber}</span>
                    {/* Honest Passenger Status Distinction */}
                    {b.liveStatus === 'live' ? (
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-green-700 bg-green-50 px-2 py-0.5 rounded-full border border-green-200">
                        <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span>
                        LIVE GPS
                      </span>
                    ) : b.liveStatus === 'signal-lost' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                        ⚠️ SIGNAL LOST
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
                        <span className="w-1.5 h-1.5 bg-blue-400 rounded-full"></span>
                        DEMO
                      </span>
                    )}
                  </div>
                  
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span className="truncate">{b.assignedRoute?.name}</span>
                    {b.liveStatus === 'live' && b.currentLocation?.speed !== undefined && (
                      <span className="font-mono font-semibold text-green-800 bg-green-50 px-1.5 py-0.5 rounded text-[10px]">
                        {b.currentLocation.speed} km/h
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-4 border-t border-gray-200 text-center bg-gray-50">
          <a href="/admin/login" className="text-gray-500 hover:text-orange-600 text-xs font-semibold uppercase tracking-widest transition-colors">Operator Login</a>
        </div>
      </div>

      {/* Map View */}
      <div className="flex-1 h-full w-full relative z-0">
        <MapContainer 
          center={mysuruCenter} 
          zoom={13} 
          zoomControl={true}
          style={{ height: '100%', width: '100%', position: 'absolute', top: 0, left: 0 }}
        >
          <MapUpdater />
          <TileLayer
            attribution='&copy; OpenStreetMap'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          
          {filteredRoutes.map(route => {
            const positions = route.stops.map(s => [s.latitude, s.longitude]);
            return (
              <React.Fragment key={route._id}>
                <Polyline positions={positions} color="#f97316" weight={5} opacity={0.7} />
                {route.stops.map((stop, i) => (
                  <Marker key={stop._id || i} position={[stop.latitude, stop.longitude]}>
                    <Popup>
                      <strong className="block mb-1">{stop.name}</strong>
                      <span className="text-xs font-medium text-gray-500">{route.name}</span>
                    </Popup>
                  </Marker>
                ))}
              </React.Fragment>
            );
          })}

          {filteredBuses.map(bus => (
            <Marker 
              key={bus._id} 
              position={[bus.currentLocation.latitude, bus.currentLocation.longitude]}
              icon={getBusIcon(bus.busNumber, bus.currentLocation.bearing, bus.liveStatus)}
            >
              <Popup>
                <div className="p-1 min-w-[160px]">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <strong className="text-sm text-gray-900">{bus.busNumber}</strong>
                    {bus.liveStatus === 'live' ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-green-100 text-green-800 rounded-full">● Live GPS</span>
                    ) : bus.liveStatus === 'signal-lost' ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-yellow-100 text-yellow-800 rounded-full">⚠️ Signal Lost</span>
                    ) : (
                      <span className="text-[10px] font-semibold px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full">Demo</span>
                    )}
                  </div>
                  <div className="text-xs text-orange-600 font-semibold mb-1.5">{bus.assignedRoute?.name}</div>
                  <div className="text-[11px] text-gray-600 pt-1 border-t border-gray-100">
                    {bus.liveStatus === 'live' ? (
                      <div className="space-y-0.5">
                        <div>Speed: <strong className="text-gray-900">{bus.currentLocation?.speed || 0} km/h</strong></div>
                        <div className="text-gray-400 text-[10px]">Verified live driver phone signal</div>
                      </div>
                    ) : bus.liveStatus === 'signal-lost' ? (
                      <div className="text-amber-700">
                        Signal lost • Last ping {formatTimeAgo(bus.currentLocation?.updatedAt)}
                      </div>
                    ) : (
                      <div className="text-gray-400 text-[10px]">
                        Automated simulation (25 km/h)
                      </div>
                    )}
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </div>
  );
}
