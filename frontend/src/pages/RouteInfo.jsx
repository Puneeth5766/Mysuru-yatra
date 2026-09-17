import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function RouteInfo() {
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [etas, setEtas] = useState({});
  const navigate = useNavigate();

  useEffect(() => {
    fetch('http://localhost:5000/api/public/routes')
      .then(res => res.json())
      .then(data => setRoutes(data))
      .catch(err => console.error('Error fetching routes:', err));
  }, []);

  useEffect(() => {
    if (selectedRouteId) {
      fetch(`http://localhost:5000/api/public/routes/${selectedRouteId}/etas`)
        .then(res => res.json())
        .then(data => {
          const etaMap = {};
          data.etas.forEach(e => { etaMap[e.stopId] = e.etaMinutes; });
          setEtas(etaMap);
        })
        .catch(err => console.error('Error fetching ETAs:', err));
    }
  }, [selectedRouteId]);

  const selectedRoute = routes.find(r => r._id === selectedRouteId);

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col">
      <header className="bg-white border-b border-orange-200 p-4 flex justify-between items-center px-8 z-10 shadow-sm relative jali-pattern">
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="flex items-center gap-3 mt-2 relative z-10">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-48 h-auto object-contain drop-shadow-sm" />
        </div>
        <nav className="flex gap-6 text-sm font-semibold text-gray-600 relative z-10">
          <button onClick={() => navigate('/')} className="hover:text-orange-600 transition-colors">Live Map</button>
          <button className="text-orange-600">Route Info</button>
          <button onClick={() => navigate('/book')} className="hover:text-orange-600 transition-colors">Tickets</button>
          <button onClick={() => navigate('/my-booking')} className="hover:text-orange-600 transition-colors">My Booking</button>
        </nav>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="w-96 bg-gray-50 border-r border-gray-200 overflow-y-auto p-6">
          <h2 className="text-sm font-bold uppercase tracking-widest text-gray-700 mb-4">Network Routes</h2>
          <div className="space-y-3">
            {routes.map(r => (
              <div 
                key={r._id} 
                onClick={() => setSelectedRouteId(r._id)}
                className={`p-4 border rounded-xl cursor-pointer transition-colors ${selectedRouteId === r._id ? 'bg-white border-orange-500 shadow-sm text-gray-900' : 'bg-white border-gray-200 hover:border-gray-300'}`}
              >
                <div className={`font-bold text-lg ${selectedRouteId === r._id ? 'text-orange-600' : 'text-gray-900'}`}>{r.name}</div>
                <div className={`text-sm mt-1 font-medium ${selectedRouteId === r._id ? 'text-gray-700' : 'text-gray-500'}`}>{r.startPoint} &rarr; {r.endPoint}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 p-10 overflow-y-auto bg-white">
          {!selectedRoute ? (
            <div className="text-gray-400 flex h-full items-center justify-center font-medium text-lg">
              Select a route to view stops and live ETAs.
            </div>
          ) : (
            <div className="max-w-3xl mx-auto">
              <div className="flex justify-between items-end border-b border-gray-200 pb-6 mb-8">
                <div>
                  <h2 className="text-3xl font-bold text-gray-900">{selectedRoute.name}</h2>
                  <p className="text-gray-500 font-medium mt-2">Active Stops & Arrival Estimates</p>
                </div>
                <button 
                  onClick={() => navigate('/book', { state: { routeId: selectedRoute._id } })}
                  className="bg-orange-600 text-white font-bold px-6 py-3 rounded-lg hover:bg-orange-700 transition-colors shadow-sm"
                >
                  Book Ticket
                </button>
              </div>

              <div className="relative pl-6">
                <div className="absolute left-[31px] top-6 bottom-6 w-1 bg-gray-200 z-0"></div>

                {selectedRoute.stops.map((stop, idx) => {
                  const eta = etas[stop._id];
                  return (
                    <div key={stop._id || idx} className="flex items-center gap-6 relative z-10 mb-4">
                      <div className="w-5 h-5 rounded-full border-4 border-white bg-orange-500 shrink-0 shadow-sm"></div>
                      <div className="flex-1 bg-white border border-gray-200 rounded-xl p-5 flex justify-between items-center shadow-sm">
                        <div>
                          <div className="font-bold text-gray-900 text-lg">{stop.name}</div>
                          <div className="text-sm text-gray-400 font-mono mt-1">{stop.latitude.toFixed(4)}, {stop.longitude.toFixed(4)}</div>
                        </div>
                        <div className="text-right">
                          {eta !== undefined && eta !== null ? (
                            <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-2 text-center min-w-[80px]">
                              <div className="text-green-700 font-bold text-xl leading-none">{eta}</div>
                              <div className="text-[10px] text-green-600 font-bold mt-1">MINS</div>
                            </div>
                          ) : (
                            <span className="text-gray-400 text-sm font-semibold">No active bus</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
