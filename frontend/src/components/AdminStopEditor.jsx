import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { projectPointToPolyline, formatDistanceKm } from '../utils/geoUtils';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

// Custom Leaflet Icons for Stop Editor
const createStopIcon = (idx, isTerminus = false) => {
  const bg = isTerminus ? '#5B1832' : '#ea580c';
  const border = isTerminus ? '#D4AF37' : '#ffffff';
  const html = `
    <div style="
      background-color: ${bg};
      color: #ffffff;
      width: 28px;
      height: 28px;
      border-radius: ${isTerminus ? '6px' : '50%'};
      border: 2px solid ${border};
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 11px;
      box-shadow: 0 2px 6px rgba(0,0,0,0.35);
      cursor: grab;
    ">
      ${idx}
    </div>
  `;
  return L.divIcon({
    className: 'stop-pin',
    html,
    iconSize: [28, 28],
    iconAnchor: [14, 14]
  });
};

const draftStopIcon = L.divIcon({
  className: 'draft-stop-pin',
  html: `
    <div style="
      background-color: #0284c7;
      color: white;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      border: 3px solid #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 14px;
      box-shadow: 0 0 0 4px rgba(2, 132, 199, 0.4), 0 3px 8px rgba(0,0,0,0.4);
      animation: pulse 1.5s infinite;
    ">
      +
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

const haltSuggestionIcon = L.divIcon({
  className: 'suggestion-halt-pin',
  html: `
    <div style="
      background-color: #7c3aed;
      color: white;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 2px solid #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      box-shadow: 0 2px 5px rgba(0,0,0,0.3);
    ">
      ⏱️
    </div>
  `,
  iconSize: [26, 26],
  iconAnchor: [13, 13]
});

const osmSuggestionIcon = L.divIcon({
  className: 'suggestion-osm-pin',
  html: `
    <div style="
      background-color: #0d9488;
      color: white;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 2px solid #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      box-shadow: 0 2px 5px rgba(0,0,0,0.3);
    ">
      🚏
    </div>
  `,
  iconSize: [26, 26],
  iconAnchor: [13, 13]
});

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng);
    }
  });
  return null;
}

function MapBoundsFitter({ polylineCoords }) {
  const map = useMap();
  useEffect(() => {
    if (polylineCoords && polylineCoords.length > 1) {
      const bounds = L.latLngBounds(polylineCoords);
      map.fitBounds(bounds, { padding: [40, 40] });
    }
  }, [map, polylineCoords]);
  return null;
}

export default function AdminStopEditor({ routeId, token, onClose, onRouteUpdated }) {
  const [route, setRoute] = useState(null);
  const [stops, setStops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Editable Route Display Name
  const [displayName, setDisplayName] = useState('');
  const [savingDisplayName, setSavingDisplayName] = useState(false);

  // Draft New Stop State
  const [draftStop, setDraftStop] = useState(null);
  const [draftForm, setDraftForm] = useState({
    name: '',
    nameKannada: '',
    type: 'regular',
    confirmed: true
  });
  const [inlineValidationError, setInlineValidationError] = useState('');
  const [savingStop, setSavingStop] = useState(false);

  // Suggestions Layer
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [candidateData, setCandidateData] = useState({ haltCandidates: [], osmCandidates: [], candidates: [], osmStatus: '' });
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvDryRunResult, setCsvDryRunResult] = useState(null);
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvError, setCsvError] = useState('');

  // Fetch Route Details & Stops
  const fetchRouteAndStops = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const [routeRes, stopsRes] = await Promise.all([
        fetch(`${API_BASE}/api/public/routes/${routeId}`),
        fetch(`${API_BASE}/api/admin/routes/${routeId}/stops`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      if (!routeRes.ok) throw new Error('Failed to load route details');
      const routeData = await routeRes.json();
      setRoute(routeData);
      setDisplayName(routeData.displayName || routeData.name);

      if (stopsRes.ok) {
        const stopData = await stopsRes.json();
        setStops(Array.isArray(stopData.stops) ? stopData.stops : []);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Error loading route data');
    } finally {
      setLoading(false);
    }
  }, [routeId, token]);

  useEffect(() => {
    fetchRouteAndStops();
  }, [fetchRouteAndStops]);

  // Extract Route Polyline Vertices
  const polylineCoords = useMemo(() => {
    if (!route || !route.geometry || !route.geometry.coordinates) return [];
    // GeoJSON is [lon, lat] -> Leaflet requires [lat, lon]
    return route.geometry.coordinates.map(c => [c[1], c[0]]);
  }, [route]);

  // Route Vertices for Client-Side Snapping Projection
  const routeVertices = useMemo(() => {
    if (!route || !route.geometry || !route.geometry.coordinates) return [];
    let cumulative = 0;
    return route.geometry.coordinates.map((c, i, arr) => {
      const lat = c[1];
      const lon = c[0];
      if (i > 0) {
        const prevLat = arr[i - 1][1];
        const prevLon = arr[i - 1][0];
        // Approximate distance
        const dLat = (lat - prevLat) * 111139;
        const dLon = (lon - prevLon) * 111139 * Math.cos(((lat + prevLat) / 2) * (Math.PI / 180));
        cumulative += Math.sqrt(dLat * dLat + dLon * dLon);
      }
      return { latitude: lat, longitude: lon, chainageMeters: cumulative };
    });
  }, [route]);

  // Fetch Suggestions
  const fetchSuggestions = async () => {
    setLoadingSuggestions(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/routes/${routeId}/candidate-stops`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setCandidateData(data);
      }
    } catch (err) {
      console.warn('Failed to load candidate suggestions:', err);
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleToggleSuggestions = (e) => {
    const checked = e.target.checked;
    setShowSuggestions(checked);
    if (checked && (!candidateData.candidates || candidateData.candidates.length === 0)) {
      fetchSuggestions();
    }
  };

  // Map Click -> Propose New Stop
  const handleMapClick = (latlng) => {
    if (!routeVertices || routeVertices.length < 2) return;

    const proj = projectPointToPolyline({ latitude: latlng.lat, longitude: latlng.lng }, routeVertices);

    setInlineValidationError('');
    setSuccessMessage('');

    // Pre-check snapping distance
    if (proj.crossTrackDistanceMeters > 50) {
      setInlineValidationError(
        `Coordinate is ${proj.crossTrackDistanceMeters.toFixed(1)}m from route line. Maximum allowed snapping distance is 50m.`
      );
    }

    setDraftStop({
      rawLat: latlng.lat,
      rawLon: latlng.lng,
      snappedLat: proj.nearestPoint.latitude,
      snappedLon: proj.nearestPoint.longitude,
      snapDistanceMeters: proj.crossTrackDistanceMeters,
      chainage: proj.alongRouteDistanceMeters
    });

    setDraftForm({
      name: '',
      nameKannada: '',
      type: 'regular',
      confirmed: true
    });
  };

  // Drag existing stop
  const handleStopDrag = async (stopId, newLat, newLng) => {
    setInlineValidationError('');
    setSuccessMessage('');
    try {
      const res = await fetch(`${API_BASE}/api/admin/stops/${stopId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          latitude: newLat,
          longitude: newLng
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to update stop location');
      }

      setSuccessMessage(`Stop "${data.name}" moved to ${(data.chainage / 1000).toFixed(2)} km (snapped ${data.snapDistanceMeters.toFixed(1)}m).`);
      fetchRouteAndStops();
    } catch (err) {
      setInlineValidationError(`Drag error: ${err.message}`);
      fetchRouteAndStops(); // Reset to server state
    }
  };

  // Save Proposed Stop
  const handleSaveDraftStop = async (e) => {
    e.preventDefault();
    setInlineValidationError('');
    setSavingStop(true);

    if (!draftForm.name || !draftForm.name.trim()) {
      setInlineValidationError('Stop name is required.');
      setSavingStop(false);
      return;
    }

    try {
      const payload = {
        name: draftForm.name.trim(),
        nameKannada: draftForm.nameKannada.trim() || undefined,
        latitude: draftStop.rawLat,
        longitude: draftStop.rawLon,
        type: draftForm.type,
        confirmed: Boolean(draftForm.confirmed)
      };

      const res = await fetch(`${API_BASE}/api/admin/routes/${routeId}/stops`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Validation error saving stop');
      }

      setSuccessMessage(`✓ Stop "${data.name}" added at ${(data.chainage / 1000).toFixed(2)} km (snapped ${data.snapDistanceMeters.toFixed(1)}m).`);
      setDraftStop(null);
      fetchRouteAndStops();
      if (onRouteUpdated) onRouteUpdated();
    } catch (err) {
      setInlineValidationError(err.message);
    } finally {
      setSavingStop(false);
    }
  };

  // Delete Stop
  const handleDeleteStop = async (stop) => {
    const confirmed = window.confirm(`Are you sure you want to delete stop "${stop.name}"?`);
    if (!confirmed) return;

    try {
      const res = await fetch(`${API_BASE}/api/admin/stops/${stop._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Failed to delete stop');
      }
      setSuccessMessage(`✓ Stop "${stop.name}" deleted.`);
      fetchRouteAndStops();
      if (onRouteUpdated) onRouteUpdated();
    } catch (err) {
      alert(`Error deleting stop: ${err.message}`);
    }
  };

  // Accept Candidate Suggestion
  const handleSelectSuggestion = (candidate) => {
    setInlineValidationError('');
    setSuccessMessage('');

    setDraftStop({
      rawLat: candidate.latitude,
      rawLon: candidate.longitude,
      snappedLat: candidate.latitude,
      snappedLon: candidate.longitude,
      snapDistanceMeters: candidate.snapDistanceMeters || 0,
      chainage: candidate.chainage
    });

    // Suggestion hint: Provide as initial draft text, but require admin to verify/save
    setDraftForm({
      name: candidate.suggestedName || '',
      nameKannada: candidate.nameKannada || '',
      type: 'regular',
      confirmed: true
    });
  };

  // Save Route Display Name
  const handleSaveDisplayName = async () => {
    if (!displayName.trim()) return;
    setSavingDisplayName(true);
    try {
      const res = await fetch(`${API_BASE}/api/routes/${routeId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ displayName: displayName.trim() })
      });
      if (res.ok) {
        const updated = await res.json();
        setRoute(prev => ({ ...prev, displayName: updated.displayName }));
        setSuccessMessage('✓ Route display name updated.');
        if (onRouteUpdated) onRouteUpdated();
      }
    } catch (err) {
      alert(`Failed to update display name: ${err.message}`);
    } finally {
      setSavingDisplayName(false);
    }
  };

  // CSV Template Download
  const handleDownloadCsvTemplate = () => {
    const csvContent = "name,nameKannada,latitude,longitude,type,confirmed\n" +
      "Mysuru Bus Stand,ಮೈಸೂರು ಬಸ್ ನಿಲ್ದಾಣ,12.2106,76.6956,terminus,true\n" +
      "Suburban Stand,ಉಪನಗರ ನಿಲ್ದಾಣ,12.3090,76.7020,regular,true\n" +
      "North Terminus,ಉತ್ತರ ನಿಲ್ದಾಣ,12.3338,76.6932,terminus,true\n";
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'route_1851_stops_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // CSV Dry-Run Preview
  const handleCsvDryRun = async () => {
    if (!csvText.trim()) {
      setCsvError('Please enter or paste CSV content.');
      return;
    }
    setCsvLoading(true);
    setCsvError('');
    setCsvDryRunResult(null);

    try {
      const res = await fetch(`${API_BASE}/api/admin/routes/${routeId}/stops/bulk-csv`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ csvText, dryRun: true })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to preview CSV');
      setCsvDryRunResult(data);
    } catch (err) {
      setCsvError(err.message);
    } finally {
      setCsvLoading(false);
    }
  };

  // CSV Confirm Import
  const handleCsvCommitImport = async () => {
    setCsvLoading(true);
    setCsvError('');

    try {
      const res = await fetch(`${API_BASE}/api/admin/routes/${routeId}/stops/bulk-csv`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ csvText, dryRun: false })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to import CSV stops');

      setSuccessMessage(`✓ Successfully imported ${data.savedCount} stops from CSV.`);
      setCsvModalOpen(false);
      setCsvText('');
      setCsvDryRunResult(null);
      fetchRouteAndStops();
      if (onRouteUpdated) onRouteUpdated();
    } catch (err) {
      setCsvError(err.message);
    } finally {
      setCsvLoading(false);
    }
  };

  const isRouteReady = stops.length >= 2;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[3000] p-2 sm:p-4 overflow-hidden">
      <div className="bg-white w-full max-w-7xl h-[95vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-gray-200">
        
        {/* Top Header & Readiness Banner */}
        <div className="bg-white border-b border-gray-200 p-4 px-6 relative">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl">🛠️</span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold text-gray-900">
                    Stop Editor: {route?.displayName || 'Route 1851'}
                  </h2>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                    Real Depot Trip (17.44 km)
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  Click along route line to add stops (snaps within 50m). Drag stops to re-position live.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setCsvModalOpen(true)}
                className="px-3 py-2 text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 border border-gray-300 rounded-lg transition-colors cursor-pointer"
              >
                📥 CSV Bulk Import
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-white bg-gray-900 hover:bg-gray-800 rounded-lg transition-colors cursor-pointer"
              >
                Close Editor
              </button>
            </div>
          </div>

          {/* Readiness & Display Name Bar */}
          <div className="mt-4 pt-3 border-t border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Readiness Banner */}
            <div>
              {isRouteReady ? (
                <div className="inline-flex items-center gap-2 text-xs font-bold text-green-800 bg-green-50 border border-green-300 px-3 py-1.5 rounded-lg shadow-2xs">
                  <span>✅</span>
                  <span>Route is Ready ({stops.length} confirmed stops defined)</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 px-3 py-1.5 rounded-lg shadow-2xs">
                  <span>⚠️</span>
                  <span>Stops are pending (at least 2 confirmed stops required before route is ready)</span>
                </div>
              )}
            </div>

            {/* Public Display Name Editor */}
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-gray-600 whitespace-nowrap">
                Public Name:
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Route 1851 (Suburban Express)"
                className="text-xs border border-gray-300 rounded-md px-2.5 py-1.5 w-60 focus:outline-none focus:ring-2 focus:ring-orange-500 font-medium"
              />
              <button
                onClick={handleSaveDisplayName}
                disabled={savingDisplayName}
                className="text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 px-3 py-1.5 rounded-md transition-colors cursor-pointer"
              >
                {savingDisplayName ? 'Saving...' : 'Save Name'}
              </button>
            </div>
          </div>
        </div>

        {/* Status Messages */}
        {successMessage && (
          <div className="bg-green-50 border-b border-green-200 text-green-800 text-xs font-semibold px-6 py-2 flex items-center justify-between">
            <span>{successMessage}</span>
            <button onClick={() => setSuccessMessage('')} className="text-green-600 hover:text-green-900 font-bold">×</button>
          </div>
        )}
        {errorMessage && (
          <div className="bg-red-50 border-b border-red-200 text-red-700 text-xs font-semibold px-6 py-2 flex items-center justify-between">
            <span>⚠️ {errorMessage}</span>
            <button onClick={() => setErrorMessage('')} className="text-red-500 hover:text-red-900 font-bold">×</button>
          </div>
        )}

        {/* Main Body: Map & Sidebar Split */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
          
          {/* MAP VIEW */}
          <div className="flex-1 h-full min-h-[350px] relative z-0">
            {polylineCoords.length > 0 ? (
              <MapContainer
                center={polylineCoords[0] || [12.2958, 76.6394]}
                zoom={13}
                style={{ height: '100%', width: '100%', position: 'absolute', top: 0, left: 0 }}
              >
                <TileLayer
                  attribution='&copy; OpenStreetMap'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapBoundsFitter polylineCoords={polylineCoords} />
                <MapClickHandler onMapClick={handleMapClick} />

                {/* Real Route Polyline */}
                <Polyline
                  positions={polylineCoords}
                  pathOptions={{
                    color: '#ea580c',
                    weight: 6,
                    opacity: 0.85
                  }}
                />

                {/* Confirmed Stops */}
                {stops.map((s, idx) => {
                  const lat = s.location?.latitude;
                  const lon = s.location?.longitude;
                  if (lat === undefined || lon === undefined) return null;

                  return (
                    <Marker
                      key={s._id || idx}
                      position={[lat, lon]}
                      draggable={true}
                      icon={createStopIcon(idx + 1, s.type === 'terminus')}
                      eventHandlers={{
                        dragend(e) {
                          const pos = e.target.getLatLng();
                          handleStopDrag(s._id, pos.lat, pos.lng);
                        }
                      }}
                    >
                      <Popup>
                        <div className="p-1 min-w-[180px]">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-sm text-gray-900">{idx + 1}. {s.name}</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 uppercase">
                              {s.type}
                            </span>
                          </div>
                          {s.nameKannada && (
                            <div className="text-xs text-orange-600 font-medium mb-1">{s.nameKannada}</div>
                          )}
                          <div className="text-xs text-gray-500 font-mono">
                            Chainage: {formatDistanceKm(s.chainage)}
                          </div>
                          <div className="text-[10px] text-gray-400 mt-1">
                            Snap distance: {s.snapDistanceMeters?.toFixed(1) || '0.0'}m
                          </div>
                          <div className="mt-2 pt-2 border-t border-gray-100 flex justify-between items-center">
                            <span className="text-[10px] text-gray-400">Drag pin to move</span>
                            <button
                              onClick={() => handleDeleteStop(s)}
                              className="text-red-600 hover:text-red-800 text-xs font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}

                {/* Draft Stop Pin */}
                {draftStop && (
                  <Marker
                    position={[draftStop.snappedLat, draftStop.snappedLon]}
                    icon={draftStopIcon}
                  >
                    <Popup autoPan={true}>
                      <div className="p-1 text-xs">
                        <strong>Draft Stop Snapped</strong>
                        <div>Distance to line: {draftStop.snapDistanceMeters.toFixed(1)}m</div>
                        <div>Chainage: {formatDistanceKm(draftStop.chainage)}</div>
                      </div>
                    </Popup>
                  </Marker>
                )}

                {/* Suggestions Layer */}
                {showSuggestions && candidateData.candidates && candidateData.candidates.map((cand, idx) => (
                  <Marker
                    key={idx}
                    position={[cand.latitude, cand.longitude]}
                    icon={cand.source === 'depot-halt' ? haltSuggestionIcon : osmSuggestionIcon}
                  >
                    <Popup>
                      <div className="p-1 min-w-[200px]">
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-xs font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                            {cand.source === 'depot-halt' ? '⏱️ Recorded In-Route Halt' : '🚏 OpenStreetMap Tag'}
                          </span>
                        </div>
                        <div className="font-bold text-gray-900 text-sm mb-1">
                          {cand.suggestedName}
                        </div>
                        <p className="text-xs text-gray-600 mb-2 leading-relaxed">
                          {cand.reason}
                        </p>
                        <div className="text-[11px] font-semibold text-amber-700 bg-amber-50 p-1.5 rounded mb-2 border border-amber-200">
                          ⚠️ Suggestion, verify on the ground
                        </div>
                        <button
                          onClick={() => handleSelectSuggestion(cand)}
                          className="w-full text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white py-1.5 rounded transition-colors cursor-pointer"
                        >
                          + Add as Proposed Stop
                        </button>
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            ) : (
              <div className="flex items-center justify-center h-full text-gray-400">
                Loading route map...
              </div>
            )}

            {/* Suggestions Toggle Overlay */}
            <div className="absolute top-4 right-4 z-[1000] bg-white/95 backdrop-blur-xs border border-gray-200 rounded-xl p-3 shadow-md max-w-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showSuggestions}
                  onChange={handleToggleSuggestions}
                  className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500"
                />
                <span className="text-xs font-bold text-gray-900">
                  Show Suggestions Layer
                </span>
              </label>
              <p className="text-[10px] text-gray-500 mt-1 leading-snug">
                In-route halts from recorded trip & OpenStreetMap bus stops.
              </p>
              {loadingSuggestions && (
                <div className="text-[10px] text-purple-600 mt-1 font-semibold">
                  Loading suggestions...
                </div>
              )}
              {showSuggestions && candidateData.osmStatus && (
                <div className="text-[10px] text-gray-500 mt-1 italic border-t border-gray-100 pt-1">
                  {candidateData.osmStatus}
                </div>
              )}
            </div>
          </div>

          {/* SIDE PANEL: STOPS LIST & DRAFT FORM */}
          <div className="w-full lg:w-[420px] bg-gray-50 border-t lg:border-t-0 lg:border-l border-gray-200 flex flex-col h-full overflow-hidden">
            
            {/* Draft Form Modal / Accordion */}
            {draftStop && (
              <div className="p-4 bg-orange-50/70 border-b border-orange-200 shrink-0">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse"></span>
                    Configure New Stop
                  </h4>
                  <button
                    onClick={() => setDraftStop(null)}
                    className="text-xs text-gray-400 hover:text-gray-700 font-bold"
                  >
                    Cancel
                  </button>
                </div>

                {inlineValidationError && (
                  <div className="bg-red-100 border border-red-300 text-red-800 text-xs p-2.5 rounded-lg mb-3 font-medium">
                    ⚠️ {inlineValidationError}
                  </div>
                )}

                <div className="text-[11px] text-gray-600 mb-3 bg-white p-2.5 rounded-md border border-gray-200 space-y-0.5">
                  <div>Snapped to route line: <strong>{draftStop.snapDistanceMeters.toFixed(1)}m</strong></div>
                  <div>Along-route distance: <strong>{formatDistanceKm(draftStop.chainage)}</strong></div>
                </div>

                <form onSubmit={handleSaveDraftStop} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Stop Name (English) *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Suburb Bus Station"
                      value={draftForm.name}
                      onChange={(e) => setDraftForm(prev => ({ ...prev, name: e.target.value }))}
                      required
                      className="w-full bg-white border border-gray-300 text-gray-900 text-xs p-2.5 rounded-md focus:ring-2 focus:ring-orange-500 font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Stop Name (Kannada, optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. ಉಪನಗರ ಬಸ್ ನಿಲ್ದಾಣ"
                      value={draftForm.nameKannada}
                      onChange={(e) => setDraftForm(prev => ({ ...prev, nameKannada: e.target.value }))}
                      className="w-full bg-white border border-gray-300 text-gray-900 text-xs p-2.5 rounded-md focus:ring-2 focus:ring-orange-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Type</label>
                      <select
                        value={draftForm.type}
                        onChange={(e) => setDraftForm(prev => ({ ...prev, type: e.target.value }))}
                        className="w-full bg-white border border-gray-300 text-gray-900 text-xs p-2 rounded-md"
                      >
                        <option value="regular">Regular Stop</option>
                        <option value="terminus">Terminus</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Status</label>
                      <select
                        value={draftForm.confirmed ? 'true' : 'false'}
                        onChange={(e) => setDraftForm(prev => ({ ...prev, confirmed: e.target.value === 'true' }))}
                        className="w-full bg-white border border-gray-300 text-gray-900 text-xs p-2 rounded-md"
                      >
                        <option value="true">Confirmed</option>
                        <option value="false">Draft / Candidate</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingStop}
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs py-2.5 rounded-lg transition-colors cursor-pointer shadow-sm"
                  >
                    {savingStop ? 'Validating & Saving...' : 'Save & Confirm Stop'}
                  </button>
                </form>
              </div>
            )}

            {/* Stops Header */}
            <div className="p-4 bg-white border-b border-gray-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
                  Confirmed Stops ({stops.length})
                </h3>
                <p className="text-[11px] text-gray-500">
                  Order is strictly computed along route line chainage.
                </p>
              </div>
            </div>

            {/* STOPS LIST */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {stops.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-gray-200 text-gray-400">
                  <div className="text-3xl mb-2">📍</div>
                  <p className="text-xs font-semibold text-gray-600 mb-1">No stops added yet</p>
                  <p className="text-[11px] text-gray-400">
                    Click anywhere on or near the orange route line to snap and create the first stop.
                  </p>
                </div>
              ) : (
                stops.map((s, idx) => {
                  const prevStop = idx > 0 ? stops[idx - 1] : null;
                  const deltaKm = prevStop ? ((s.chainage - prevStop.chainage) / 1000).toFixed(2) : '0.00';

                  return (
                    <div
                      key={s._id || idx}
                      className="p-3.5 bg-white border border-gray-200 rounded-xl hover:border-orange-400 transition-colors shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5">
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5 ${s.type === 'terminus' ? 'bg-[#5B1832]' : 'bg-orange-600'}`}>
                            {idx + 1}
                          </span>
                          <div>
                            <div className="font-bold text-sm text-gray-900 leading-tight">
                              {s.name}
                            </div>
                            {s.nameKannada && (
                              <div className="text-xs text-orange-600 font-medium mt-0.5">
                                {s.nameKannada}
                              </div>
                            )}
                          </div>
                        </div>

                        <button
                          onClick={() => handleDeleteStop(s)}
                          className="text-red-500 hover:text-red-700 text-xs font-bold p-1 transition-colors cursor-pointer"
                          title="Delete Stop"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500 font-mono">
                        <div>
                          From start: <strong>{formatDistanceKm(s.chainage)}</strong>
                        </div>
                        {idx > 0 && (
                          <div>
                            Prev: <strong>+{deltaKm} km</strong>
                          </div>
                        )}
                        <span className={`px-1.5 py-0.2 rounded text-[10px] uppercase font-bold ${s.type === 'terminus' ? 'bg-purple-100 text-purple-800' : 'bg-gray-100 text-gray-600'}`}>
                          {s.type}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-3 bg-gray-100 border-t border-gray-200 text-center text-[10px] text-gray-500">
              Mysore Yatra Transit Stop Registry • Real Depot Geometry Engine
            </div>
          </div>
        </div>
      </div>

      {/* CSV Bulk Import Modal */}
      {csvModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[3100] p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full p-6 border border-gray-200 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Bulk Import Stops from CSV</h3>
                <p className="text-xs text-gray-500">Preview and validate stops with dry-run before committing.</p>
              </div>
              <button
                onClick={() => setCsvModalOpen(false)}
                className="text-gray-400 hover:text-gray-700 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {csvError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg mb-3 font-semibold">
                ⚠️ {csvError}
              </div>
            )}

            <div className="flex justify-between items-center mb-2">
              <label className="text-xs font-bold text-gray-700 uppercase">CSV Data Content</label>
              <button
                onClick={handleDownloadCsvTemplate}
                className="text-xs text-orange-600 hover:text-orange-800 font-semibold underline cursor-pointer"
              >
                📄 Download Sample CSV Template
              </button>
            </div>

            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="name,nameKannada,latitude,longitude,type,confirmed&#10;Suburban Stand,ಉಪನಗರ ನಿಲ್ದಾಣ,12.3090,76.7020,regular,true"
              className="w-full font-mono text-xs p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 mb-4"
            />

            {/* Dry Run Preview Report */}
            {csvDryRunResult && (
              <div className="flex-1 overflow-y-auto mb-4 border border-gray-200 rounded-lg p-3 bg-gray-50 text-xs">
                <div className="flex items-center justify-between font-bold mb-2">
                  <span>Validation Preview:</span>
                  <span className="text-xs">
                    Total: {csvDryRunResult.totalRows} | Valid: <span className="text-green-600">{csvDryRunResult.validCount}</span> | Errors: <span className="text-red-600">{csvDryRunResult.errorCount}</span>
                  </span>
                </div>

                <div className="space-y-1.5">
                  {csvDryRunResult.rows.map(r => (
                    <div
                      key={r.row}
                      className={`p-2 rounded border text-[11px] ${r.errors.length > 0 ? 'bg-red-50 border-red-200 text-red-900' : 'bg-green-50 border-green-200 text-green-900'}`}
                    >
                      <div className="flex justify-between items-center font-bold">
                        <span>Row {r.row}: {r.name || 'Unnamed'}</span>
                        <span>{r.errors.length === 0 ? `✓ Snapped ${r.snapDistanceMeters?.toFixed(1)}m (${formatDistanceKm(r.chainage)})` : '❌ Invalid'}</span>
                      </div>
                      {r.errors.length > 0 && (
                        <div className="text-red-700 font-semibold mt-1">
                          {r.errors.join('; ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-3 pt-2 border-t border-gray-100">
              <button
                onClick={handleCsvDryRun}
                disabled={csvLoading}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold py-2.5 rounded-lg text-xs cursor-pointer transition-colors"
              >
                {csvLoading ? 'Validating...' : '🔍 Validate / Preview'}
              </button>

              {csvDryRunResult && csvDryRunResult.validCount > 0 && (
                <button
                  onClick={handleCsvCommitImport}
                  disabled={csvLoading}
                  className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-bold py-2.5 rounded-lg text-xs cursor-pointer transition-colors shadow-sm"
                >
                  {csvLoading ? 'Importing...' : `Confirm & Import ${csvDryRunResult.validCount} Stops`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
