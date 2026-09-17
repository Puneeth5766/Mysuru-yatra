import React, { useState, useEffect } from 'react';

export default function BusManager({ token }) {
  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [busNumber, setBusNumber] = useState('');
  const [assignedRoute, setAssignedRoute] = useState('');
  const [status, setStatus] = useState('inactive');

  const fetchData = async () => {
    try {
      const [busesRes, routesRes] = await Promise.all([
        fetch('http://localhost:5000/api/buses', { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch('http://localhost:5000/api/routes', { headers: { 'Authorization': `Bearer ${token}` } })
      ]);
      
      if (busesRes.ok) setBuses(await busesRes.json());
      if (routesRes.ok) setRoutes(await routesRes.json());
    } catch (err) {
      console.error('Failed to fetch data', err);
    }
  };

  useEffect(() => {
    fetchData();
  }, [token]);

  const handleCreateBus = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('http://localhost:5000/api/buses', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ 
          busNumber, 
          assignedRoute: assignedRoute || null, 
          status 
        })
      });
      if (res.ok) {
        setBusNumber('');
        setAssignedRoute('');
        setStatus('inactive');
        fetchData();
      }
    } catch (err) {
      console.error('Failed to create bus', err);
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await fetch(`http://localhost:5000/api/buses/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) fetchData();
    } catch (err) {
      console.error('Failed to delete bus', err);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 flex flex-col h-full shadow-sm">
      <h3 className="text-xl font-bold mb-6 text-gray-900 border-b border-gray-100 pb-4">Fleet Management</h3>
      
      <form onSubmit={handleCreateBus} className="mb-8 grid grid-cols-4 gap-4">
        <div className="col-span-1">
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Unit ID</label>
          <input type="text" className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" value={busNumber} onChange={e => setBusNumber(e.target.value)} required />
        </div>
        <div className="col-span-1">
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Assignment</label>
          <select className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" value={assignedRoute} onChange={e => setAssignedRoute(e.target.value)}>
            <option value="">Unassigned</option>
            {routes.map(r => (
              <option key={r._id} value={r._id}>{r.name}</option>
            ))}
          </select>
        </div>
        <div className="col-span-1">
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Status</label>
          <select className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="inactive">Offline</option>
            <option value="active">Active Track</option>
          </select>
        </div>
        <div className="col-span-1 flex items-end">
          <button type="submit" className="w-full bg-green-600 text-white font-bold px-4 py-2.5 rounded-md hover:bg-green-700 transition-colors">Register</button>
        </div>
      </form>

      <div className="flex-1 overflow-auto border border-gray-200 rounded-lg">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase">
            <tr>
              <th className="p-4 font-semibold">Unit ID</th>
              <th className="p-4 font-semibold">Route</th>
              <th className="p-4 font-semibold">Telemetry</th>
              <th className="p-4 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-gray-700">
            {buses.map(b => (
              <tr key={b._id} className="hover:bg-gray-50 transition-colors">
                <td className="p-4 font-bold text-gray-900">{b.busNumber}</td>
                <td className="p-4 text-orange-600 font-semibold">{b.assignedRoute ? b.assignedRoute.name : 'UNASSIGNED'}</td>
                <td className="p-4">
                  {b.status === 'active' 
                    ? <span className="inline-flex items-center gap-1.5 font-bold text-green-700"><span className="w-2 h-2 rounded-full bg-green-500"></span>ACTIVE</span> 
                    : <span className="inline-flex items-center gap-1.5 font-bold text-gray-400"><span className="w-2 h-2 rounded-full bg-gray-300"></span>OFFLINE</span>}
                </td>
                <td className="p-4 text-right">
                  <button onClick={() => handleDelete(b._id)} className="text-red-500 hover:text-red-600 font-semibold text-xs transition-colors">Decommission</button>
                </td>
              </tr>
            ))}
            {buses.length === 0 && (
              <tr><td colSpan="4" className="p-6 text-center text-gray-400 italic">No vehicles in registry.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
