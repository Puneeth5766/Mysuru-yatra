import React, { useState, useEffect } from 'react';

export default function RouteManager({ token }) {
  const [routes, setRoutes] = useState([]);
  const [name, setName] = useState('');
  const [startPoint, setStartPoint] = useState('');
  const [endPoint, setEndPoint] = useState('');
  const [stops, setStops] = useState([]);
  
  const [stopName, setStopName] = useState('');
  const [stopLat, setStopLat] = useState('');
  const [stopLng, setStopLng] = useState('');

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
  }, [token]);

  const handleAddStop = (e) => {
    e.preventDefault();
    if (stopName && stopLat && stopLng) {
      setStops([...stops, { name: stopName, latitude: Number(stopLat), longitude: Number(stopLng) }]);
      setStopName('');
      setStopLat('');
      setStopLng('');
    }
  };

  const handleCreateRoute = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('http://localhost:5000/api/routes', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name, startPoint, endPoint, stops })
      });
      if (res.ok) {
        setName('');
        setStartPoint('');
        setEndPoint('');
        setStops([]);
        fetchRoutes();
      }
    } catch (err) {
      console.error('Failed to create route', err);
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await fetch(`http://localhost:5000/api/routes/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) fetchRoutes();
    } catch (err) {
      console.error('Failed to delete route', err);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 flex flex-col h-full shadow-sm">
      <h3 className="text-xl font-bold mb-6 text-gray-900 border-b border-gray-100 pb-4">Route Management</h3>
      
      <form onSubmit={handleCreateRoute} className="mb-8">
        <div className="grid grid-cols-3 gap-4 mb-5">
          <input type="text" placeholder="Route Name" className="bg-white border border-gray-300 text-gray-900 p-3 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" value={name} onChange={e => setName(e.target.value)} required />
          <input type="text" placeholder="Start Point" className="bg-white border border-gray-300 text-gray-900 p-3 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" value={startPoint} onChange={e => setStartPoint(e.target.value)} required />
          <input type="text" placeholder="End Point" className="bg-white border border-gray-300 text-gray-900 p-3 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" value={endPoint} onChange={e => setEndPoint(e.target.value)} required />
        </div>
        
        <div className="mb-5 p-5 border border-gray-200 rounded-lg bg-gray-50">
          <h4 className="text-sm font-semibold text-gray-700 mb-4">Stops Sequence</h4>
          {stops.length > 0 && (
            <div className="mb-4 space-y-2">
              {stops.map((s, i) => (
                <div key={i} className="flex justify-between items-center text-sm border-b border-gray-200 pb-2">
                  <span className="font-semibold text-gray-900">{i + 1}. {s.name}</span>
                  <span className="text-gray-500 font-mono text-xs">{s.latitude.toFixed(4)}, {s.longitude.toFixed(4)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-3 items-center">
            <input type="text" placeholder="Stop Name (e.g. Palace)" className="bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm w-2/5 focus:outline-none focus:ring-2 focus:ring-orange-500" value={stopName} onChange={e => setStopName(e.target.value)} />
            <input type="number" step="any" placeholder="Lat" className="bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm w-1/4 focus:outline-none focus:ring-2 focus:ring-orange-500" value={stopLat} onChange={e => setStopLat(e.target.value)} />
            <input type="number" step="any" placeholder="Lng" className="bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm w-1/4 focus:outline-none focus:ring-2 focus:ring-orange-500" value={stopLng} onChange={e => setStopLng(e.target.value)} />
            <button onClick={handleAddStop} type="button" className="bg-gray-200 text-gray-700 font-bold px-4 py-2.5 rounded-md text-sm hover:bg-gray-300 transition-colors whitespace-nowrap">Add Stop</button>
          </div>
        </div>

        <button type="submit" className="bg-orange-600 text-white font-bold px-4 py-3 rounded-lg w-full hover:bg-orange-700 transition-colors">Deploy Route</button>
      </form>

      <div className="flex-1 overflow-auto border border-gray-200 rounded-lg">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase">
            <tr>
              <th className="p-4 font-semibold">Route ID</th>
              <th className="p-4 font-semibold">Terminals</th>
              <th className="p-4 font-semibold">Stops</th>
              <th className="p-4 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-gray-700">
            {routes.map(r => (
              <tr key={r._id} className="hover:bg-gray-50 transition-colors">
                <td className="p-4 font-bold text-gray-900">{r.name}</td>
                <td className="p-4">{r.startPoint} &rarr; {r.endPoint}</td>
                <td className="p-4">{r.stops.length}</td>
                <td className="p-4 text-right">
                  <button onClick={() => handleDelete(r._id)} className="text-red-500 hover:text-red-600 font-semibold text-xs transition-colors">Delete</button>
                </td>
              </tr>
            ))}
            {routes.length === 0 && (
              <tr><td colSpan="4" className="p-6 text-center text-gray-400 italic">No routes in system.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
