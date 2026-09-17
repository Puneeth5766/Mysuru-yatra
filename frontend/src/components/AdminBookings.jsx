import React, { useState, useEffect } from 'react';

export default function AdminBookings({ token }) {
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState(null);
  const [routeFilter, setRouteFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [routes, setRoutes] = useState([]);

  const fetchBookings = async () => {
    try {
      let url = 'http://localhost:5000/api/bookings/admin';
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
      const res = await fetch('http://localhost:5000/api/bookings/admin/stats', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) setStats(await res.json());
    } catch (err) {
      console.error('Failed to fetch stats', err);
    }
  };

  const fetchRoutes = async () => {
    try {
      const res = await fetch('http://localhost:5000/api/routes', {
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
      const res = await fetch(`http://localhost:5000/api/bookings/admin/${id}/cancel`, {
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

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 flex flex-col h-full shadow-sm col-span-1 xl:col-span-2">
      <h3 className="text-xl font-bold mb-6 text-gray-900 border-b border-gray-100 pb-4">Manifest & Reports</h3>
      
      {/* KPI Stats */}
      {stats && (
        <div className="grid grid-cols-4 gap-4 mb-8">
          <div className="bg-gray-50 border border-gray-200 p-5 rounded-lg">
            <div className="text-xs font-semibold text-gray-500 mb-1">Total Bookings</div>
            <div className="text-3xl font-bold text-gray-900">{stats.totalBookings}</div>
          </div>
          <div className="bg-gray-50 border border-gray-200 p-5 rounded-lg border-l-4 border-l-green-500">
            <div className="text-xs font-semibold text-gray-500 mb-1">Active Tickets</div>
            <div className="text-3xl font-bold text-green-700">{stats.activeBookings}</div>
          </div>
          <div className="bg-gray-50 border border-gray-200 p-5 rounded-lg border-l-4 border-l-orange-500">
            <div className="text-xs font-semibold text-gray-500 mb-1">Active Passengers</div>
            <div className="text-3xl font-bold text-orange-600">{stats.totalPassengers}</div>
          </div>
          <div className="bg-gray-50 border border-gray-200 p-5 rounded-lg border-l-4 border-l-red-500">
            <div className="text-xs font-semibold text-gray-500 mb-1">Cancellations</div>
            <div className="text-3xl font-bold text-red-600">{stats.cancelledBookings}</div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-4 mb-4">
        <select 
          className="bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 min-w-[200px]"
          value={routeFilter}
          onChange={e => setRouteFilter(e.target.value)}
        >
          <option value="">All Routes</option>
          {routes.map(r => (
            <option key={r._id} value={r._id}>{r.name}</option>
          ))}
        </select>
        
        <select 
          className="bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 min-w-[150px]"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="booked">Booked</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto border border-gray-200 rounded-lg">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase">
            <tr>
              <th className="p-4 font-semibold">Ref Code</th>
              <th className="p-4 font-semibold">Passenger</th>
              <th className="p-4 font-semibold">Route & Stops</th>
              <th className="p-4 font-semibold">Seats</th>
              <th className="p-4 font-semibold">Status</th>
              <th className="p-4 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-gray-700">
            {bookings.map(b => (
              <tr key={b._id} className="hover:bg-gray-50 transition-colors">
                <td className="p-4 font-mono font-bold text-gray-900">{b.referenceCode}</td>
                <td className="p-4">
                  <div className="font-bold text-gray-900">{b.passengerName}</div>
                  <div className="text-xs text-gray-500">{b.phoneNumber}</div>
                </td>
                <td className="p-4">
                  <div className="font-semibold text-gray-700">{b.route?.name}</div>
                  <div className="text-xs text-gray-500">{b.boardingStop} &rarr; {b.destinationStop}</div>
                </td>
                <td className="p-4 font-bold text-gray-900">{b.seats}</td>
                <td className="p-4">
                  {b.status === 'booked' 
                    ? <span className="text-green-700 text-xs font-bold bg-green-50 px-2.5 py-1 rounded-md border border-green-200">Booked</span> 
                    : <span className="text-red-700 text-xs font-bold bg-red-50 px-2.5 py-1 rounded-md border border-red-200">Cancelled</span>}
                </td>
                <td className="p-4 text-right">
                  {b.status === 'booked' && (
                    <button onClick={() => handleCancel(b._id)} className="text-red-600 hover:text-red-700 font-semibold text-xs transition-colors">Cancel</button>
                  )}
                </td>
              </tr>
            ))}
            {bookings.length === 0 && (
              <tr><td colSpan="6" className="p-6 text-center text-gray-400 italic">No bookings found matching filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
