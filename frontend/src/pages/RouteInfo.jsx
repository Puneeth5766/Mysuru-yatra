import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceKm } from '../utils/geoUtils';
import { useLanguage } from '../context/LanguageContext';
import LanguageToggle from '../components/LanguageToggle';
import BottomNav from '../components/BottomNav';
import { MYSURU_VERIFIED_STOPS, enrichRouteWithStops } from '../utils/mysuruTransitData';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function RouteInfo() {
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [etas, setEtas] = useState({});
  const [etaEngineInfo, setEtaEngineInfo] = useState(null);
  const [routeSegments, setRouteSegments] = useState([]);
  const [segmentsSummary, setSegmentsSummary] = useState(null);
  const [selectedStopId, setSelectedStopId] = useState(null);
  const [loadingEtas, setLoadingEtas] = useState(false);
  const [activeView, setActiveView] = useState('stops'); // 'stops' | 'segments'
  const navigate = useNavigate();
  const { language, t, getStopName } = useLanguage();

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

      // 1. Fetch ETAs with WP4 Calibrated Adaptive Engine details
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
          setEtaEngineInfo({
            engine: data.engine,
            engineName: data.engineName,
            engineDescription: data.engineDescription,
            activeBus: data.activeBus
          });
        })
        .catch(err => console.error('Error fetching ETAs:', err))
        .finally(() => setLoadingEtas(false));

      // 2. Fetch WP4 Route Segments & Real Speed Profile
      fetch(`${API_BASE}/api/public/routes/${selectedRouteId}/segments`)
        .then(res => {
          if (!res.ok) return null;
          return res.json();
        })
        .then(data => {
          if (data && Array.isArray(data.segments)) {
            setRouteSegments(data.segments);
            setSegmentsSummary(data.summary);
          } else {
            setRouteSegments([]);
            setSegmentsSummary(null);
          }
        })
        .catch(err => {
          console.warn('Segments endpoint returned error:', err);
          setRouteSegments([]);
          setSegmentsSummary(null);
        });
    }
  }, [selectedRouteId]);

  const enrichedRoutes = useMemo(() => {
    return routes.map(r => enrichRouteWithStops(r, MYSURU_VERIFIED_STOPS));
  }, [routes]);

  const selectedRoute = useMemo(() => {
    return enrichedRoutes.find(r => r._id === selectedRouteId);
  }, [enrichedRoutes, selectedRouteId]);

  const isRealDepot = selectedRoute?.dataSource === 'real-depot';
  const stopsPending = selectedRoute?.stopsPending !== undefined
    ? selectedRoute.stopsPending
    : (!selectedRoute?.stops || selectedRoute.stops.length < 2);

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col pb-20 md:pb-0">
      <header
        className="bg-white border-b border-orange-200 px-4 sm:px-8 py-3 sm:py-4 flex justify-between items-center z-10 shadow-sm relative jali-pattern"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}
      >
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="flex items-center gap-3 relative z-10">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-36 sm:w-48 h-auto object-contain drop-shadow-sm" />
        </div>
        <div className="flex items-center gap-3 sm:gap-4 relative z-10">
          <nav className="hidden md:flex gap-4 sm:gap-6 text-sm font-semibold text-gray-600 items-center">
            <button onClick={() => navigate('/')} className="hover:text-orange-600 transition-colors cursor-pointer">
              {t('nav_map')}
            </button>
            <button className="text-orange-600 font-bold cursor-default">
              {t('nav_routes')}
            </button>
            <button onClick={() => navigate('/book')} className="hover:text-orange-600 transition-colors cursor-pointer">
              {t('nav_book')}
            </button>
            <button onClick={() => navigate('/my-booking')} className="hover:text-orange-600 transition-colors cursor-pointer">
              {t('nav_my_booking')}
            </button>
            <button onClick={() => navigate('/validate')} className="text-orange-600 bg-orange-50 px-3 py-1 rounded-lg border border-orange-200 hover:bg-orange-100 transition-colors text-xs font-bold cursor-pointer">
              {t('nav_validate')}
            </button>
            <button onClick={() => navigate('/admin/login')} className="hover:text-orange-600 transition-colors text-xs bg-gray-100 px-3 py-1.5 rounded-lg border border-gray-200 cursor-pointer">
              {t('nav_operator')}
            </button>
          </nav>
          <LanguageToggle compact={true} />
        </div>
      </header>

      <div className="flex flex-col md:flex-row flex-1 overflow-y-auto md:overflow-hidden">
        {/* Routes Sidebar */}
        <div className="w-full md:w-80 lg:w-96 bg-gray-50 border-b md:border-b-0 md:border-r border-gray-200 overflow-x-auto md:overflow-y-auto p-4 sm:p-6 shrink-0">
          <h2 className="text-xs font-bold uppercase tracking-widest text-gray-700 mb-4">
            Transit Corridors ({enrichedRoutes.length})
          </h2>
          <div className="space-y-3">
            {enrichedRoutes.map(r => {
              const isSelected = selectedRouteId === r._id;
              const isReal = r.dataSource === 'real-depot';

              return (
                <div
                  key={r._id}
                  onClick={() => {
                    setSelectedRouteId(r._id);
                    setSelectedStopId(null);
                    setActiveView('stops');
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
              <div className="border-b border-gray-200 pb-6 mb-6">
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

              {/* WP4 ETA ENGINE TRANSPARENCY BANNER */}
              {isRealDepot ? (
                <div className="bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 border border-orange-200 rounded-2xl p-5 mb-6 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                        Calibrated, Adaptive ETA Engine
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200">
                          WP4 Live
                        </span>
                      </h3>
                    </div>
                    {etaEngineInfo?.activeBus && (
                      <div className="text-xs font-medium text-gray-700 bg-white/90 px-3 py-1 rounded-lg border border-orange-200 shadow-2xs flex items-center gap-2">
                        <span>🚍 <strong>{etaEngineInfo.activeBus.busNumber}</strong></span>
                        <span>•</span>
                        <span>Live Speed: <strong>{etaEngineInfo.activeBus.currentSpeed} km/h</strong></span>
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-gray-700 leading-relaxed">
                    <strong>Why this engine:</strong> Analysis of the recorded trip demonstrates that delays come from <strong>halts</strong> (stop passenger dwell times & traffic signals), not slow driving. Vehicles maintain a steady <strong>28–31 km/h</strong> moving speed.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3 pt-3 border-t border-orange-200/60 text-[11px] text-gray-700">
                    <div className="bg-white/80 rounded-lg p-2.5 border border-orange-100">
                      <span className="font-bold text-orange-900 block mb-0.5">1. Segment Speed Profile</span>
                      Calculated using real 28–31 km/h empirical segment speeds.
                    </div>
                    <div className="bg-white/80 rounded-lg p-2.5 border border-orange-100">
                      <span className="font-bold text-orange-900 block mb-0.5">2. Typical Stop Halts</span>
                      Adds 30s dwell time at intermediate stops ahead.
                    </div>
                    <div className="bg-white/80 rounded-lg p-2.5 border border-orange-100">
                      <span className="font-bold text-orange-900 block mb-0.5">3. Live Speed Adjustment</span>
                      Adjusts dynamically using recent measured vehicle speed.
                    </div>
                  </div>

                  <div className="mt-3 text-[10px] text-amber-900 bg-amber-100/70 px-3 py-1.5 rounded-lg border border-amber-300 font-medium flex items-center justify-between">
                    <span>⚖️ <strong>Honest Labelling:</strong> Calibrated, adaptive ETA. It is <em>not</em> a trained machine learning model, and one trip cannot support ML.</span>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 mb-6 text-xs text-slate-700 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span>⚙️</span>
                    <span><strong>Placeholder ETA Engine:</strong> Demonstration corridor using fixed speed (25 km/h).</span>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                    Placeholder Mode
                  </span>
                </div>
              )}

              {/* VIEW SWITCHER TABS */}
              {isRealDepot && !stopsPending && routeSegments.length > 0 && (
                <div className="flex items-center gap-3 border-b border-gray-200 mb-6">
                  <button
                    onClick={() => setActiveView('stops')}
                    className={`pb-3 px-3 font-bold text-sm transition-colors cursor-pointer border-b-2 ${
                      activeView === 'stops'
                        ? 'border-orange-600 text-orange-600'
                        : 'border-transparent text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    Stops & Calibrated ETAs ({(selectedRoute.stops || []).length})
                  </button>
                  <button
                    onClick={() => setActiveView('segments')}
                    className={`pb-3 px-3 font-bold text-sm transition-colors cursor-pointer border-b-2 ${
                      activeView === 'segments'
                        ? 'border-orange-600 text-orange-600'
                        : 'border-transparent text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    Route Segments & Speed Profile ({routeSegments.length})
                  </button>
                </div>
              )}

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
              ) : activeView === 'segments' && isRealDepot ? (
                /* SEGMENTS & REAL SPEED PROFILE VIEW (WP4) */
                <div className="space-y-4">
                  {segmentsSummary && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                      <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-center">
                        <div className="text-xs text-gray-500 font-medium">Segments</div>
                        <div className="text-xl font-black text-gray-900">{segmentsSummary.totalSegments}</div>
                      </div>
                      <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-center">
                        <div className="text-xs text-gray-500 font-medium">Avg Moving Speed</div>
                        <div className="text-xl font-black text-orange-600">{segmentsSummary.avgMovingSpeedKmh} <span className="text-xs">km/h</span></div>
                      </div>
                      <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-center">
                        <div className="text-xs text-gray-500 font-medium">Moving Time</div>
                        <div className="text-xl font-black text-gray-900">{segmentsSummary.totalMovingMinutes} <span className="text-xs">min</span></div>
                      </div>
                      <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-center">
                        <div className="text-xs text-gray-500 font-medium">Halt & Dwells</div>
                        <div className="text-xl font-black text-amber-700">+{segmentsSummary.totalHaltMinutes} <span className="text-xs">min</span></div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    {routeSegments.map((seg, idx) => (
                      <div
                        key={idx}
                        className="border border-gray-200 rounded-xl p-4 bg-white hover:border-orange-400 transition-colors shadow-2xs"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-sm text-gray-900 flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-800 text-xs flex items-center justify-center font-bold">
                              {idx + 1}
                            </span>
                            {seg.fromName} &rarr; {seg.toName}
                          </span>
                          <span className="text-xs font-mono font-bold text-gray-600 bg-gray-100 px-2 py-0.5 rounded">
                            {seg.distanceKm} km
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-gray-600 pt-2 border-t border-gray-100 font-medium">
                          <div>
                            <span className="text-gray-400 block text-[10px]">PROFILE SPEED</span>
                            <strong className="text-orange-700 font-bold">{seg.baselineSpeedKmh} km/h</strong>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[10px]">MOVING TIME</span>
                            <span>{Math.round(seg.typicalMovingSeconds / 60 * 10) / 10} min</span>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[10px]">STOP DWELL</span>
                            <span className="text-amber-800">+{seg.typicalHaltSeconds}s dwell</span>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[10px]">TOTAL DURATION</span>
                            <strong className="text-gray-900 font-bold">{seg.totalSegmentMinutes} min</strong>
                          </div>
                        </div>

                        {seg.inRouteHaltsCount > 0 && (
                          <div className="mt-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1">
                            ⚠️ Includes empirical traffic signal/bottleneck halt: +{Math.round(seg.inRouteHaltsDurationSec / 60 * 10) / 10} min ({seg.inRouteHaltsDurationSec}s).
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /* STOPS & ADAPTIVE ETAS VIEW */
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
                                {idx + 1}. {getStopName(stop)}
                              </span>
                              {stop.type === 'terminus' && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800 uppercase">
                                  Terminus
                                </span>
                              )}
                            </div>

                            {/* Kannada / English alternate display */}
                            {language === 'kn' && stop.name !== getStopName(stop) && (
                              <div className="text-xs text-gray-500 font-medium mt-0.5">{stop.name}</div>
                            )}
                            {language === 'en' && stop.nameKannada && (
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
                          <div className="text-right sm:min-w-[210px] shrink-0">
                            {etaObj && etaObj.etaMinutes !== undefined && etaObj.etaMinutes !== null ? (
                              <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-center shadow-2xs">
                                <div className="text-green-800 font-black text-2xl leading-none">
                                  {etaObj.etaMinutes}
                                  <span className="text-xs font-bold text-green-700 ml-1">MINS</span>
                                </div>

                                {/* Engine Badge */}
                                <div className="text-[10px] text-green-800 font-bold mt-1">
                                  {isRealDepot ? 'Calibrated, Adaptive ETA' : 'Demo Schedule'}
                                </div>

                                {/* WP4 Delay Breakdown: Delays come from halts, not slow driving */}
                                {isRealDepot && (
                                  <div className="mt-1.5 pt-1.5 border-t border-green-200/60 text-[10px] text-left text-gray-600 space-y-0.5">
                                    <div className="flex justify-between">
                                      <span>🚗 Moving:</span>
                                      <strong className="text-gray-800">~{etaObj.movingTimeMinutes || '0'} min</strong>
                                    </div>
                                    <div className="flex justify-between">
                                      <span>🛑 Halts & Dwells:</span>
                                      <strong className="text-amber-800">+{etaObj.haltTimeMinutes || '0'} min</strong>
                                    </div>
                                    {etaObj.liveSpeedAdjustment?.applied && (
                                      <div className="flex justify-between text-[9px] text-emerald-800">
                                        <span>⚡ Live speed:</span>
                                        <span>{etaObj.liveSpeedAdjustment.measuredSpeedKmh} km/h</span>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {etaObj.lowConfidence && (
                                  <div className="text-[9px] text-amber-900 bg-amber-100/70 border border-amber-300 rounded px-1.5 py-0.5 mt-1.5 font-semibold">
                                    Low confidence (1 recorded trip; not an ML model)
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
      <BottomNav />
    </div>
  );
}
