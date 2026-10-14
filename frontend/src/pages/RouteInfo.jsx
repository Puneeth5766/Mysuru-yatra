import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceKm } from '../utils/geoUtils';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function RouteInfo() {
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [etas, setEtas] = useState({});
  const [selectedStopId, setSelectedStopId] = useState(null);
  const [loadingEtas, setLoadingEtas] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetch(`${API_BASE}/api/public/routes`)
      .then(res => res.json())
      .then(data => {
        setRoutes(data);
        if (data.length > 0 && !selectedRouteId) {
          setSelectedRouteId(data[0]._id);
        }
      })
      .catch(err => console.error('Error fetching routes:', err));
  }, []);

  useEffect(() => {
    if (selectedRouteId) {
      setLoadingEtas(true);
      fetch(`${API_BASE}/api/public/routes/${selectedRouteId}/etas`)
        .then(res => res.json())
        .then(data => {
          const etaMap = {};
          if (data && Array.isArray(data.etas)) {
            data.etas.forEach(e => {
              etaMap[e.stopId] = e;
            });
          }
          setEtas(etaMap);
        })
        .catch(err => console.error('Error fetching ETAs:', err))
        .finally(() => setLoadingEtas(false));
    }
  }, [selectedRouteId]);

  const selectedRoute = useMemo(() => {
    return routes.find(r => r._id === selectedRouteId);
  }, [routes, selectedRouteId]);

  const isRealDepot = selectedRoute?.dataSource === 'real-depot';
  const stopsPending = selectedRoute?.stopsPending !== undefined
    ? selectedRoute.stopsPending
    : (!selectedRoute?.stops || selectedRoute.stops.length < 2);

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col">
      <header className="bg-white border-b border-orange-200 p-4 flex justify-between items-center px-8 z-10 shadow-sm relative jali-pattern">
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="flex items-center gap-3 mt-2 relative z-10">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-48 h-auto object-contain drop-shadow-sm" />
        </div>
        <nav className="flex gap-6 text-sm font-semibold text-gray-600 relative z-10">
          <button onClick={() => navigate('/')} className="hover:text-orange-600 transition-colors cursor-pointer">
            Live Map
          </button>
          <button className="text-orange-600 font-bold cursor-default">
            Route Info & ETAs
          </button>
          <button onClick={() => navigate('/book')} className="hover:text-orange-600 transition-colors cursor-pointer">
            Tickets & Booking
          </button>
          <button onClick={() => navigate('/my-booking')} className="hover:text-orange-600 transition-colors cursor-pointer">
            My Booking
          </button>
        </nav>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Routes Sidebar */}
        <div className="w-80 md:w-96 bg-gray-50 border-r border-gray-200 overflow-y-auto p-6">
          <h2 className="text-xs font-bold uppercase tracking-widest text-gray-700 mb-4">
            Transit Corridors ({routes.length})
          </h2>
          <div className="space-y-3">
            {routes.map(r => {
              const isSelected = selectedRouteId === r._id;
              const isReal = r.dataSource === 'real-depot';

              return (
                <div
                  key={r._id}
                  onClick={() => {
                    setSelectedRouteId(r._id);
                    setSelectedStopId(null);
                  }}
                  className={`p-4 border rounded-xl cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-white border-orange-500 shadow-sm ring-1 ring-orange-500'
                      : 'bg-white border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`font-bold text-base ${isSelected ? 'text-orange-600' : 'text-gray-900'}`}>
                      {r.displayName || r.name}
                    </span>
                    {isReal ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                        Real Depot GPS
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                        Demo route
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-gray-500 font-medium">
                    {isReal ? (
                      <div>
                        <span>Recorded direction: {r.directionLabel || 'outbound'}</span>
                        <div className="text-gray-400 text-[11px] mt-0.5">Length: ~17.44 km</div>
                      </div>
                    ) : (
                      <span>{r.startPoint} &rarr; {r.endPoint}</span>
                    )}
                  </div>

                  {isReal && r.stopsPending && (
                    <div className="mt-2 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded inline-block border border-amber-200">
                      Stops being added
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 p-8 md:p-10 overflow-y-auto bg-white">
          {!selectedRoute ? (
            <div className="text-gray-400 flex h-full items-center justify-center font-medium text-lg">
              Select a route corridor to view stops, distances, and profile arrival estimates.
            </div>
          ) : (
            <div className="max-w-3xl mx-auto">
              
              {/* Route Header */}
              <div className="border-b border-gray-200 pb-6 mb-8">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-3">
                      <h2 className="text-3xl font-black text-gray-900">
                        {selectedRoute.displayName || selectedRoute.name}
                      </h2>
                      {isRealDepot ? (
                        <span className="text-xs font-bold px-3 py-1 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                          Real GPS Dataset
                        </span>
                      ) : (
                        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                          Demo route
                        </span>
                      )}
                    </div>

                    {/* Honest Provenance Note */}
                    <p className="text-xs text-gray-500 font-medium mt-1.5 flex items-center gap-2">
                      <span>📌 Provenance:</span>
                      <strong className="text-gray-700">{selectedRoute.provenanceNote || 'Simulated demonstration route'}</strong>
                    </p>

                    {isRealDepot && (
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Total Length: <strong>{(selectedRoute.totalLengthMeters / 1000).toFixed(2)} km</strong> • Direction: <strong>{selectedRoute.directionLabel}</strong>
                      </p>
                    )}
                  </div>

                  <div>
                    {isRealDepot && stopsPending ? (
                      <button
                        disabled
                        className="bg-gray-200 text-gray-500 font-semibold px-5 py-2.5 rounded-lg text-sm cursor-not-allowed"
                      >
                        Booking Unavailable
                      </button>
                    ) : (
                      <button
                        onClick={() => navigate('/book', { state: { routeId: selectedRoute._id } })}
                        className="bg-orange-600 hover:bg-orange-700 text-white font-bold px-6 py-3 rounded-xl transition-colors shadow-sm cursor-pointer"
                      >
                        Book Ticket &rarr;
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* STOPS LIST OR PENDING EMPTY STATE */}
              {isRealDepot && stopsPending ? (
                <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-8 text-center max-w-xl mx-auto my-12">
                  <div className="w-16 h-16 bg-amber-100 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-4">
                    🚏
                  </div>
                  <h3 className="text-xl font-bold text-gray-900 mb-2">
                    Stops for this route are being added
                  </h3>
                  <p className="text-xs text-gray-600 leading-relaxed max-w-md mx-auto mb-4">
                    The route line and speed profile have been built directly from recorded depot pings. Stop locations are currently being verified and added in the operations editor.
                  </p>
                  <div className="text-[11px] text-amber-800 font-semibold bg-amber-100/60 p-2.5 rounded-lg inline-block border border-amber-200">
                    Once at least 2 confirmed stops are configured, arrival times and booking will open automatically.
                  </div>
                </div>
              ) : (
                <div className="relative pl-6">
                  <div className="absolute left-[31px] top-6 bottom-6 w-1 bg-gray-200 z-0"></div>

                  {(selectedRoute.stops || []).map((stop, idx) => {
                    const etaObj = etas[stop.id || stop._id];
                    const isSelected = selectedStopId === (stop.id || stop._id);
                    const prevStop = idx > 0 ? selectedRoute.stops[idx - 1] : null;
                    const deltaDist = (stop.chainage !== undefined && prevStop?.chainage !== undefined)
                      ? `${((stop.chainage - prevStop.chainage) / 1000).toFixed(2)} km`
                      : null;

                    return (
                      <div
                        key={stop.id || stop._id || idx}
                        onClick={() => setSelectedStopId(stop.id || stop._id)}
                        className="flex items-start gap-6 relative z-10 mb-5 cursor-pointer group"
                      >
                        <div className={`w-5 h-5 rounded-full border-4 border-white shrink-0 mt-3 shadow-xs transition-colors ${
                          stop.type === 'terminus' ? 'bg-[#5B1832]' : (isSelected ? 'bg-orange-600 ring-2 ring-orange-400' : 'bg-orange-500')
                        }`}></div>

                        <div className={`flex-1 bg-white border rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs transition-all ${
                          isSelected ? 'border-orange-500 ring-1 ring-orange-500 bg-orange-50/20' : 'border-gray-200 hover:border-gray-300'
                        }`}>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-gray-900 text-lg">
                                {idx + 1}. {stop.name}
                              </span>
                              {stop.type === 'terminus' && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800 uppercase">
                                  Terminus
                                </span>
                              )}
                            </div>

                            {/* Kannada Local Language Display */}
                            {stop.nameKannada && (
                              <div className="text-sm text-orange-600 font-semibold mt-0.5">
                                {stop.nameKannada}
                              </div>
                            )}

                            {/* Distance Info */}
                            <div className="text-xs text-gray-400 font-mono mt-1 flex items-center gap-3">
                              {stop.chainage !== undefined && (
                                <span>From origin: <strong>{formatDistanceKm(stop.chainage)}</strong></span>
                              )}
                              {deltaDist && (
                                <span>&bull; +{deltaDist} from prev</span>
                              )}
                            </div>
                          </div>

                          {/* Arrival Estimate & Basis */}
                          <div className="text-right sm:min-w-[170px] shrink-0">
                            {etaObj && etaObj.etaMinutes !== undefined && etaObj.etaMinutes !== null ? (
                              <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-center shadow-2xs">
                                <div className="text-green-800 font-black text-2xl leading-none">
                                  {etaObj.etaMinutes}
                                  <span className="text-xs font-bold text-green-700 ml-1">MINS</span>
                                </div>

                                {/* Plain Language Basis (Never exact or ML) */}
                                <div className="text-[10px] text-green-700 font-medium mt-1 leading-tight">
                                  {isRealDepot ? (
                                    <span>Estimate based on 1 recorded trip</span>
                                  ) : (
                                    <span>Simulated route schedule</span>
                                  )}
                                </div>

                                {etaObj.lowConfidence && (
                                  <div className="text-[9px] text-amber-800 bg-amber-100/70 border border-amber-200 rounded px-1.5 py-0.5 mt-1 font-semibold">
                                    Low confidence (limited samples)
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-xs text-gray-400 font-medium py-2">
                                {loadingEtas ? 'Estimating...' : 'No approaching bus'}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
