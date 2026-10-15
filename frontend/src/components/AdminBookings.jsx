import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function AdminBookings({ token }) {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState(null);
  const [routeFilter, setRouteFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [routes, setRoutes] = useState([]);
  const [selectedQR, setSelectedQR] = useState(null);

  const fetchBookings = async () => {
    try {
      let url = `${API_BASE}/api/bookings/admin`;
      const params = new URLSearchParams();
      if (routeFilter) params.append('route', routeFilter);
      if (statusFilter) params.append('status', statusFilter);
      if (params.toString()) url += `?${params.toString()}`;

      const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
      if (res.ok) setBookings(await res.json());
    } catch (err) {
      console.error('Failed to fetch bookings', err);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/bookings/admin/stats`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) setStats(await res.json());
    } catch (err) {
      console.error('Failed to fetch stats', err);
    }
  };

  const fetchRoutes = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/routes`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) setRoutes(await res.json());
    } catch (err) {
      console.error('Failed to fetch routes', err);
    }
  };

  useEffect(() => {
    fetchRoutes();
    fetchStats();
  }, [token]);

  useEffect(() => {
    fetchBookings();
  }, [token, routeFilter, statusFilter]);

  const handleCancel = async (id) => {
    if (!window.confirm('Force cancel this booking?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/bookings/admin/${id}/cancel`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchBookings();
        fetchStats();
      }
    } catch (err) {
      console.error('Failed to cancel booking', err);
    }
  };

  const handleQuickValidate = async (referenceCode) => {
    try {
      const res = await fetch(`${API_BASE}/api/bookings/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: referenceCode, validatorName: 'Admin Operations' })
      });
      const data = await res.json();
      if (res.ok) {
        alert(`Validation Successful: ${data.message}`);
        fetchBookings();
        fetchStats();
      } else {
        alert(`Validation Error: ${data.message}`);
      }
    } catch (err) {
      alert(`Network Error: ${err.message}`);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-6 flex flex-col h-full shadow-sm col-span-1 xl:col-span-2 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-gray-100 gap-4">
        <div>
          <h3 className="text-xl font-bold text-gray-900">Passenger Manifest, Fares & Validation</h3>
          <p className="text-xs text-gray-500">Live booking manifest, distance-based fare revenue, and QR boarding validation.</p>
        </div>
        <button
          onClick={() => navigate('/validate')}
          className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl text-xs transition shadow-sm cursor-pointer flex items-center gap-2 self-start"
        >
          <span>🎟️</span>
          <span>Open Conductor Scanner Page</span>
        </button>
      </div>
      
      {/* KPI Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-gray-50 border border-gray-200 p-4 rounded-xl">
            <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Total Bookings</div>
            <div className="text-2xl font-black text-gray-900">{stats.totalBookings}</div>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl">
            <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider mb-1">Active (Ready)</div>
            <div className="text-2xl font-black text-emerald-800">{stats.activeBookings}</div>
          </div>
          <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl">
            <div className="text-[11px] font-bold text-blue-700 uppercase tracking-wider mb-1">Used (Boarded)</div>
            <div className="text-2xl font-black text-blue-800">{stats.usedBookings || 0}</div>
          </div>
          <div className="bg-rose-50 border border-rose-200 p-4 rounded-xl">
            <div className="text-[11px] font-bold text-rose-700 uppercase tracking-wider mb-1">Cancellations</div>
            <div className="text-2xl font-black text-rose-800">{stats.cancelledBookings}</div>
          </div>
          <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl col-span-2 md:col-span-1">
            <div className="text-[11px] font-bold text-amber-800 uppercase tracking-wider mb-1">Total Fare Revenue</div>
            <div className="text-2xl font-black text-amber-900 font-mono">₹{stats.totalRevenue || 0}</div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-4">
        <select 
          className="bg-white border border-gray-300 text-gray-900 p-2.5 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500 min-w-[200px]"
          value={routeFilter}
          onChange={e => setRouteFilter(e.target.value)}
        >
          <option value="">All Routes</option>
          {routes.map(r => (
            <option key={r._id} value={r._id}>{r.displayName || r.name}</option>
          ))}
        </select>
        
        <select 
          className="bg-white border border-gray-300 text-gray-900 p-2.5 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500 min-w-[150px]"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="booked">Booked (Active)</option>
          <option value="used">Used (Boarded)</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto border border-gray-200 rounded-xl">
        <table className="w-full text-left text-xs whitespace-nowrap">
          <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-bold uppercase text-[10px]">
            <tr>
              <th className="p-3.5">Ref & QR</th>
              <th className="p-3.5">Passenger</th>
              <th className="p-3.5">Route & Journey</th>
              <th className="p-3.5">Distance & Fare</th>
              <th className="p-3.5">Seats</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5 text-right">Validation Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-gray-700">
            {bookings.map(b => (
              <tr key={b._id} className="hover:bg-gray-50/60 transition-colors">
                <td className="p-3.5">
                  <div className="flex items-center gap-2">
                    {b.qrCodeDataUrl ? (
                      <button 
                        onClick={() => setSelectedQR(b)}
                        title="Click to expand QR Code"
                        className="cursor-pointer hover:opacity-80"
                      >
                        <img src={b.qrCodeDataUrl} alt="QR" className="w-8 h-8 rounded border border-gray-300 p-0.5 bg-white" />
                      </button>
                    ) : (
                      <span className="w-8 h-8 rounded bg-gray-100 flex items-center justify-center text-[10px] text-gray-400">QR</span>
                    )}
                    <span className="font-mono font-bold text-gray-900">{b.referenceCode}</span>
                  </div>
                </td>
                <td className="p-3.5">
                  <div className="font-bold text-gray-900">{b.passengerName}</div>
                  <div className="text-[11px] text-gray-500 font-mono">{b.phoneNumber}</div>
                </td>
                <td className="p-3.5">
                  <div className="font-semibold text-gray-900">{b.route?.displayName || b.route?.name}</div>
                  <div className="text-[11px] text-gray-500">{b.boardingStop} &rarr; {b.destinationStop}</div>
                </td>
                <td className="p-3.5">
                  <div className="font-bold text-emerald-700">₹{b.totalFare || '—'}</div>
                  <div className="text-[11px] text-gray-400">{b.distanceKm ? `${b.distanceKm} km` : '—'}</div>
                </td>
                <td className="p-3.5 font-bold text-gray-900">{b.seats}</td>
                <td className="p-3.5">
                  {b.status === 'booked' ? (
                    <span className="text-emerald-800 text-[11px] font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      Booked (Active)
                    </span>
                  ) : b.status === 'used' ? (
                    <span className="text-blue-800 text-[11px] font-bold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200" title={b.usedAt ? `Used: ${new Date(b.usedAt).toLocaleString()}` : ''}>
                      Used (Boarded)
                    </span>
                  ) : (
                    <span className="text-rose-800 text-[11px] font-bold bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                      Cancelled
                    </span>
                  )}
                </td>
                <td className="p-3.5 text-right space-x-2">
                  {b.status === 'booked' && (
                    <>
                      <button 
                        onClick={() => handleQuickValidate(b.referenceCode)}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-[11px] transition shadow-xs cursor-pointer"
                      >
                        ✓ Validate
                      </button>
                      <button 
                        onClick={() => handleCancel(b._id)} 
                        className="text-rose-600 hover:text-rose-800 font-semibold text-[11px] transition cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {b.status === 'used' && (
                    <span className="text-[11px] font-medium text-gray-400 italic">
                      Boarded {b.usedAt ? new Date(b.usedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {bookings.length === 0 && (
              <tr>
                <td colSpan="7" className="p-8 text-center text-gray-400 italic">
                  No bookings found matching filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* QR Modal when clicked */}
      {selectedQR && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <h4 className="font-bold text-gray-900 text-sm">Ticket QR Code</h4>
            <div className="flex justify-center">
              <img src={selectedQR.qrCodeDataUrl} alt="QR" className="w-56 h-56 rounded-xl border border-gray-200 p-2 shadow-sm" />
            </div>
            <div className="font-mono text-2xl font-extrabold text-gray-900">{selectedQR.referenceCode}</div>
            <p className="text-xs text-gray-500">
              {selectedQR.passengerName} • {selectedQR.boardingStop} → {selectedQR.destinationStop} (₹{selectedQR.totalFare})
            </p>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  const ref = selectedQR.referenceCode;
                  setSelectedQR(null);
                  navigate(`/validate?code=${ref}`);
                }}
                className="flex-1 py-2 bg-orange-600 text-white font-bold rounded-xl text-xs hover:bg-orange-700 transition"
              >
                Validate in Scanner
              </button>
              <button
                onClick={() => setSelectedQR(null)}
                className="px-4 py-2 bg-gray-100 text-gray-700 font-semibold rounded-xl text-xs hover:bg-gray-200 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
