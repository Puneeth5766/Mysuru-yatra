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
  const [aboutDataOpen, setAboutDataOpen] = useState(false);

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
                liveStatus: b.liveStatus || 'simulated',
                source: b.currentLocation?.source || 'simulated'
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

    // Real-Time Location Updates (Driver Phone, Simulator & Replay Engine)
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

    // Real-Time Bus Status Updates (live, signal-lost, simulated)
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

  // Stale pings check (>60s) for driver-phone GPS only (replay is controlled by server)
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
      <div className="w-80 md:w-88 bg-white border-r border-gray-200 flex flex-col z-[1000] shadow-2xl relative">
        <div className="p-6 border-b border-orange-200 bg-white relative jali-pattern">
          <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>

          <div className="flex items-center gap-3 mb-5 mt-2 relative z-10">
            <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-48 h-auto object-contain drop-shadow-sm" />
          </div>

          <nav className="flex flex-col gap-3 text-sm font-semibold text-gray-600 mt-4 relative z-10">
            <button className="text-orange-600 text-left flex items-center gap-2 cursor-pointer font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-600"></span> Live Map
            </button>
            <button onClick={() => window.location.href='/routes'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> Route Info & ETAs
            </button>
            <button onClick={() => window.location.href='/book'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> Tickets & Booking
            </button>
            <button onClick={() => window.location.href='/my-booking'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors cursor-pointer">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> My Booking
            </button>
          </nav>
        </div>

        <div className="p-6 flex-1 overflow-y-auto bg-white">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Display Route</label>
          <select
            className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md mb-6 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer font-medium"
            value={selectedRouteId}
            onChange={(e) => setSelectedRouteId(e.target.value)}
          >
            <option value="all">All Active Routes</option>
            {routes.map(r => (
              <option key={r._id} value={r._id}>
                {r.displayName || r.name} {r.dataSource === 'demo' ? '(Demo route)' : '(Real depot GPS)'}
              </option>
            ))}
          </select>

          <div className="flex items-center justify-between mb-3">
            <label className="text-sm font-semibold text-gray-700">Vehicles in Service</label>
            <span className="text-xs font-mono font-bold text-gray-500">
              {filteredBuses.length} active
            </span>
          </div>

          <div className="space-y-3">
            {filteredBuses.length === 0 ? (
              <div className="text-gray-500 text-xs p-4 bg-gray-50 rounded-xl border border-gray-200 text-center">
                No active vehicles broadcasting right now.
              </div>
            ) : (
              filteredBuses.map(b => {
                const isReplay = b.source === 'replay' || (b.currentLocation?.source === 'replay') || b.busNumber.includes('REPLAY');
                const isAssumedReturn = isReplay && (b.legType === 'assumed-return' || b.isAssumed);
                const isLive = !isReplay && b.liveStatus === 'live';
                const isSignalLost = !isReplay && b.liveStatus === 'signal-lost';

                return (
                  <div key={b._id} className="p-3.5 border border-gray-200 rounded-xl bg-white hover:border-orange-500 transition-colors shadow-2xs">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-sm text-gray-900 flex items-center gap-1.5">
                        <span>🚍</span> {b.busNumber}
                      </span>

                      {/* Three Honest Passenger Statuses */}
                      {isReplay ? (
                        isAssumedReturn ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded-full">
                            🔄 Return (Assumed)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-900 bg-orange-100 border border-orange-300 px-2 py-0.5 rounded-full">
                            📼 Recorded trip
                          </span>
                        )
                      ) : isLive ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-green-800 bg-green-100 border border-green-300 px-2 py-0.5 rounded-full">
                          <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-ping"></span>
                          Live GPS
                        </span>
                      ) : isSignalLost ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full">
                          ⚠️ Signal Lost
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700 bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-full">
                          🤖 Demo
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-xs text-gray-600">
                      <span className="truncate font-medium">{b.assignedRoute?.displayName || b.assignedRoute?.name || 'Assigned Route'}</span>
                      {b.currentLocation?.speed !== undefined && (
                        <span className="font-mono font-bold text-gray-900 bg-gray-50 px-1.5 py-0.5 rounded text-[11px]">
                          {b.currentLocation.speed} km/h
                        </span>
                      )}
                    </div>

                    {/* Plain Language Data Provenance Line */}
                    <div className="text-[11px] text-gray-500 mt-2 pt-2 border-t border-gray-100 leading-snug">
                      {isReplay ? (
                        isAssumedReturn ? (
                          <span className="text-amber-800 font-medium">
                            Recorded trip, return leg assumed (only outbound recorded on 1 Sep 2026).
                          </span>
                        ) : (
                          <span className="text-orange-800 font-medium">
                            Replay of a real GPS trip recorded on 1 Sep 2026.
                          </span>
                        )
                      ) : isLive ? (
                        <span className="text-green-800">
                          Live driver phone signal. Last ping: {formatTimeAgo(b.currentLocation?.updatedAt)}.
                        </span>
                      ) : isSignalLost ? (
                        <span className="text-amber-700">
                          Signal lost. Last ping: {formatTimeAgo(b.currentLocation?.updatedAt)}.
                        </span>
                      ) : (
                        <span className="text-gray-500">
                          Automated demo simulation route.
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="p-4 border-t border-gray-200 text-center bg-gray-50">
          <a href="/admin/login" className="text-gray-500 hover:text-orange-600 text-xs font-semibold uppercase tracking-widest transition-colors">
            Operations Console Login &rarr;
          </a>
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

          {/* Polyline Rendering with Honest Route Style Distinction */}
          {filteredRoutes.map(route => {
            const isRealDepot = route.dataSource === 'real-depot';

            let polylinePositions = [];
            if (isRealDepot && route.geometry && route.geometry.coordinates) {
              polylinePositions = route.geometry.coordinates.map(c => [c[1], c[0]]);
            } else if (route.stops && route.stops.length > 0) {
              polylinePositions = route.stops.map(s => [
                s.location?.latitude !== undefined ? s.location.latitude : s.latitude,
                s.location?.longitude !== undefined ? s.location.longitude : s.longitude
              ]).filter(p => !isNaN(p[0]) && !isNaN(p[1]));
            }

            return (
              <React.Fragment key={route._id}>
                {polylinePositions.length > 1 && (
                  <Polyline
                    positions={polylinePositions}
                    pathOptions={{
                      color: isRealDepot ? '#ea580c' : '#94a3b8',
                      weight: isRealDepot ? 6 : 4,
                      opacity: isRealDepot ? 0.9 : 0.75,
                      dashArray: isRealDepot ? undefined : '6, 6'
                    }}
                  />
                )}

                {/* Confirmed Stops */}
                {(route.stops || []).map((stop, i) => {
                  const lat = stop.location?.latitude !== undefined ? stop.location.latitude : stop.latitude;
                  const lon = stop.location?.longitude !== undefined ? stop.location.longitude : stop.longitude;
                  if (lat === undefined || lon === undefined || isNaN(lat) || isNaN(lon)) return null;

                  return (
                    <Marker key={stop._id || stop.id || i} position={[lat, lon]}>
                      <Popup>
                        <div className="p-1">
                          <strong className="block text-sm mb-0.5">{stop.name}</strong>
                          {stop.nameKannada && (
                            <div className="text-xs text-orange-600 font-semibold mb-1">{stop.nameKannada}</div>
                          )}
                          <span className="text-xs font-medium text-gray-500">
                            {route.displayName || route.name}
                            {isRealDepot ? ' (Real Depot Route)' : ' (Demo route)'}
                          </span>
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
                  <div className="p-1 min-w-[200px]">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <strong className="text-sm text-gray-900">{bus.busNumber}</strong>
                      {isReplay ? (
                        isAssumedReturn ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-900 rounded-full">
                            🔄 Return (Assumed)
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-orange-100 text-orange-900 rounded-full">
                            📼 Recorded trip
                          </span>
                        )
                      ) : isLive ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-green-100 text-green-800 rounded-full">
                          ● Live GPS
                        </span>
                      ) : isSignalLost ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full">
                          ⚠️ Signal Lost
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full">
                          🤖 Demo
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-orange-600 font-bold mb-1">
                      {bus.assignedRoute?.displayName || bus.assignedRoute?.name || 'Transit Route'}
                    </div>

                    <div className="text-[11px] text-gray-600 pt-1.5 border-t border-gray-100 space-y-1">
                      <div>Speed: <strong className="text-gray-900">{bus.currentLocation?.speed || 0} km/h</strong></div>

                      {isReplay ? (
                        <div className="text-orange-900 font-medium text-[10px] bg-orange-50 p-1.5 rounded border border-orange-200">
                          {isAssumedReturn ? (
                            'Recorded trip, return leg assumed (only outbound recorded on 1 Sep 2026).'
                          ) : (
                            'Replay of a real GPS trip recorded on 1 Sep 2026.'
                          )}
                        </div>
                      ) : isLive ? (
                        <div className="text-green-700 text-[10px]">
                          Verified live driver phone signal.
                        </div>
                      ) : isSignalLost ? (
                        <div className="text-amber-700 text-[10px]">
                          Signal lost • Last ping {formatTimeAgo(bus.currentLocation?.updatedAt)}.
                        </div>
                      ) : (
                        <div className="text-gray-400 text-[10px]">
                          Automated simulation demonstration bus.
                        </div>
                      )}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>

        {/* COMPACT MAP LEGEND */}
        <div className="absolute bottom-6 right-6 z-[1000] bg-white/95 backdrop-blur-xs border border-gray-200 rounded-xl p-3.5 shadow-xl max-w-xs text-xs space-y-2">
          <div className="flex items-center justify-between font-bold text-gray-900 border-b border-gray-100 pb-1.5">
            <span>Map Legend & Data Integrity</span>
            <button
              onClick={() => setAboutDataOpen(true)}
              className="text-[11px] text-orange-600 hover:text-orange-800 font-semibold underline cursor-pointer"
            >
              ℹ️ About this data
            </button>
          </div>

          <div className="space-y-1.5 text-[11px] text-gray-700">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-green-500 shrink-0"></span>
              <span><strong>Live GPS</strong>: Driver phone telemetry</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-600 shrink-0"></span>
              <span><strong>Recorded trip</strong>: 1 Sep 2026 depot trip</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-500 shrink-0"></span>
              <span><strong>Demo</strong>: Automated simulated bus</span>
            </div>
            <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
              <span className="w-4 h-1 bg-orange-600 rounded shrink-0"></span>
              <span>Solid line: Route 1851 (real geometry)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-4 h-0.5 border-t border-dashed border-gray-400 shrink-0"></span>
              <span>Dashed line: Demo routes</span>
            </div>
          </div>
        </div>

        {/* ABOUT THIS DATA MODAL */}
        {aboutDataOpen && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[3000] p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-gray-200">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-xl">📊</span>
                  <h3 className="text-lg font-bold text-gray-900">About Mysore Yatra Data</h3>
                </div>
                <button
                  onClick={() => setAboutDataOpen(false)}
                  className="text-gray-400 hover:text-gray-700 text-lg font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-3.5 text-xs text-gray-700 leading-relaxed max-h-[70vh] overflow-y-auto">
                <div>
                  <h4 className="font-bold text-green-700 mb-1 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-green-500"></span> Live GPS (Driver Phone)
                  </h4>
                  <p>
                    Positions and speeds received in real-time from a driver's mobile device during an active service run. If the phone loses connection for over 60 seconds, the bus is transparently marked <strong>Signal Lost</strong>.
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-orange-700 mb-1 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-orange-600"></span> Recorded Trip (Route 1851)
                  </h4>
                  <p>
                    Cleaned, empirical GPS data recorded by a city bus in Mysuru on <strong>1 September 2026</strong>. The replay engine faithfully interpolates along these real pings. Because depot sensors only logged the outbound journey, any retracing return leg is explicitly marked as an <strong>assumption</strong>.
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-500"></span> Demo Buses & Routes
                  </h4>
                  <p>
                    Automated simulations provided for demonstration of ticketing and station schedules. They do not represent real vehicles on the road.
                  </p>
                </div>

                <div className="bg-orange-50 border border-orange-200 p-3 rounded-xl text-orange-900">
                  <strong className="block mb-1">Estimated Time of Arrival (ETA) Transparency:</strong>
                  Arrival times for Route 1851 are derived from empirical travel times and halt durations recorded during that single trip (divided into 250m speed bins). They are empirical estimates based on one recorded trip, not guarantees or machine learning predictions.
                </div>

                <div className="text-[11px] text-gray-400 pt-2 border-t border-gray-100">
                  Zero internal depot identifiers or raw sensor serials are exposed to passengers.
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-gray-100">
                <button
                  onClick={() => setAboutDataOpen(false)}
                  className="w-full bg-gray-900 hover:bg-gray-800 text-white font-bold py-2.5 rounded-xl text-xs transition-colors cursor-pointer"
                >
                  Understood
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
