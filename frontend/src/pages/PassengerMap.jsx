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

const busIconCache = {};
const getBusIcon = (busNumber, bearing = 0) => {
  // A clean, realistic SVG bus icon facing right initially. We apply a CSS transform rotation using the bearing.
  const svgIcon = `
    <div style="transform: rotate(${bearing}deg); width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; transition: transform 0.5s ease;">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="#f97316" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0px 2px 3px rgba(0,0,0,0.3));">
        <path d="M4 16C4 17.1 4.9 18 6 18H7C7 19.66 8.34 21 10 21C11.66 21 13 19.66 13 18H17V15H4V16ZM10 19.5C9.17 19.5 8.5 18.83 8.5 18C8.5 17.17 9.17 16.5 10 16.5C10.83 16.5 11.5 17.17 11.5 18C11.5 18.83 10.83 19.5 10 19.5ZM20 6H17V3L12 3L7 3V6H4C2.9 6 2 6.9 2 8V13C2 14.1 2.9 15 4 15H17.5L22 10.5V8C22 6.9 21.1 6 20 6ZM18.5 13H17V9H20.2L18.5 13ZM15 13H7V8H15V13Z" fill="#16a34a"/>
        <path d="M12 3H17V6H12V3Z" fill="#f97316"/>
        <circle cx="10" cy="18" r="1.5" fill="white"/>
      </svg>
      <div style="position: absolute; top: -10px; background: white; border: 1px solid #d1d5db; border-radius: 4px; padding: 2px 4px; font-size: 10px; font-weight: bold; color: #111827; box-shadow: 0 1px 2px rgba(0,0,0,0.1); white-space: nowrap; transform: rotate(-${bearing}deg);">
        ${busNumber}
      </div>
    </div>
  `;

  // We must recreate the icon when bearing changes significantly if we want smooth CSS rotation without messing up React Leaflet's internal marker instances. 
  // Actually, standard Leaflet divIcon doesn't auto-update innerHTML dynamically on prop change unless re-rendered. We will recreate it per render, but to prevent marker unmounting, the Leaflet marker needs a dedicated plugin or we just create a new icon.
  // Wait, if we create a new icon, React-Leaflet will update the marker's icon but the DOM node is replaced, breaking CSS transitions.
  // Let's use a pure JS approach for bearing if possible, OR just return a new icon. Since bearing updates every 3 seconds, a new icon swap is okay if we use Leaflet's internal smooth move plugin.
  // We'll stick to a simple divIcon recreation. The position transition will still be slightly jumpy on Leaflet unless we use a plugin, but let's just output the rotated HTML.
  
  return L.divIcon({
    className: 'bus-marker-container',
    html: svgIcon,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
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

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [routesRes, busesRes] = await Promise.all([
          fetch('http://localhost:5000/api/public/routes'),
          fetch('http://localhost:5000/api/public/buses')
        ]);
        
        if (routesRes.ok) setRoutes(await routesRes.json());
        if (busesRes.ok) {
          const busesData = await busesRes.json();
          const busMap = {};
          busesData.forEach(b => {
            if (b.currentLocation) busMap[b._id] = b;
          });
          setBuses(busMap);
        }
      } catch (err) {
        console.error('Error fetching data:', err);
      }
    };

    fetchData();

    const socket = io('http://localhost:5000');
    socket.on('busLocationUpdate', (data) => {
      setBuses(prev => {
        const bus = prev[data.busId];
        if (!bus) {
          return {
            ...prev,
            [data.busId]: {
              _id: data.busId,
              busNumber: data.busNumber,
              assignedRoute: data.route,
              status: 'active',
              currentLocation: {
                latitude: data.latitude,
                longitude: data.longitude,
                bearing: data.bearing || 0,
                updatedAt: data.timestamp
              }
            }
          };
        }
        return {
          ...prev,
          [data.busId]: {
            ...bus,
            currentLocation: {
              latitude: data.latitude,
              longitude: data.longitude,
              bearing: data.bearing || 0,
              updatedAt: data.timestamp
            }
          }
        };
      });
    });

    return () => socket.disconnect();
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

  const mysuruCenter = [12.2958, 76.6394];

  return (
    <div className="flex h-screen w-full bg-white font-sans overflow-hidden">
      {/* Heritage Royal Theme Sidebar - White/Orange Base */}
      <div className="w-80 bg-white border-r border-gray-200 flex flex-col z-[1000] shadow-2xl relative">
        <div className="p-6 border-b border-orange-200 bg-white relative jali-pattern">
          {/* Subtle gold top border accent */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
          
          <div className="flex items-center gap-3 mb-5 mt-2 relative z-10">
            <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-48 h-auto object-contain drop-shadow-sm" />
            <div className="hidden">
              <h1 className="text-2xl font-bold text-gray-900 font-royal tracking-wide">Mysore Yatra</h1>
            </div>
          </div>
          
          <nav className="flex flex-col gap-3 text-sm font-semibold text-gray-600 mt-4 relative z-10">
            <button className="text-orange-600 text-left flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-600"></span> Live Map
            </button>
            <button onClick={() => window.location.href='/routes'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> Route Info
            </button>
            <button onClick={() => window.location.href='/book'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> Tickets
            </button>
            <button onClick={() => window.location.href='/my-booking'} className="hover:text-orange-600 text-left flex items-center gap-2 transition-colors">
              <span className="w-1.5 h-1.5 rounded-full bg-transparent"></span> My Booking
            </button>
          </nav>
        </div>
        
        <div className="p-6 flex-1 overflow-y-auto bg-white">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Display Route</label>
          <select 
            className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md mb-8 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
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
                <div key={b._id} className="flex items-center justify-between p-3 border border-gray-200 rounded-md bg-white hover:border-orange-500 transition-colors">
                  <div>
                    <span className="font-bold text-gray-900 block">{b.busNumber}</span>
                    <span className="text-xs text-gray-500 mt-0.5 block">{b.assignedRoute?.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-green-700 bg-green-50 px-2 py-1 rounded-full border border-green-200">
                    <div className="w-1.5 h-1.5 bg-green-500 rounded-full"></div>
                    ON TIME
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
              icon={getBusIcon(bus.busNumber, bus.currentLocation.bearing)}
            >
              <Popup>
                <strong>{bus.busNumber}</strong><br/>
                <span className="text-xs">{bus.assignedRoute?.name}</span>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </div>
  );
}
