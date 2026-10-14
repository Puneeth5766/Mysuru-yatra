import React, { useState, useEffect } from 'react';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function BusManager({ token }) {
  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [busNumber, setBusNumber] = useState('');
  const [assignedRoute, setAssignedRoute] = useState('');
  const [status, setStatus] = useState('inactive');

  // Driver Access Code Modal State
  const [codeModal, setCodeModal] = useState({ open: false, busNumber: '', code: '', busId: '' });
  const [copied, setCopied] = useState(false);
  const [loadingCode, setLoadingCode] = useState(false);
  const [codeError, setCodeError] = useState('');

  const fetchData = async () => {
    try {
      const [busesRes, routesRes] = await Promise.all([
        fetch(`${API_BASE}/api/buses`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/api/routes`, { headers: { Authorization: `Bearer ${token}` } })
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
      const res = await fetch(`${API_BASE}/api/buses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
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
    if (!window.confirm('Are you sure you want to decommission this vehicle?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/buses/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) fetchData();
    } catch (err) {
      console.error('Failed to delete bus', err);
    }
  };

  // Generate / Regenerate Driver Access Code
  const handleGenerateCode = async (bus) => {
    if (bus.hasDriverCode) {
      const confirmed = window.confirm(
        `Bus ${bus.busNumber} already has an active driver code.\n\nGenerating a new code will IMMEDIATELY INVALIDATE the old code and disconnect any active driver. Do you want to proceed?`
      );
      if (!confirmed) return;
    }

    setLoadingCode(true);
    setCodeError('');
    setCopied(false);

    try {
      const res = await fetch(`${API_BASE}/api/buses/${bus._id}/driver-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to generate driver code');

      setCodeModal({
        open: true,
        busNumber: bus.busNumber,
        busId: bus._id,
        code: data.driverCode
      });
      fetchData();
    } catch (err) {
      alert(`Error generating code: ${err.message}`);
    } finally {
      setLoadingCode(false);
    }
  };

  // Revoke Driver Access Code
  const handleRevokeCode = async (bus) => {
    const confirmed = window.confirm(
      `Revoke driver access code for Bus ${bus.busNumber}?\n\nThe driver will be immediately disconnected, and any active live trip will be terminated.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`${API_BASE}/api/buses/${bus._id}/driver-code`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to revoke code');

      alert(`Driver code revoked for Bus ${bus.busNumber}.`);
      fetchData();
    } catch (err) {
      alert(`Error revoking code: ${err.message}`);
    }
  };

  const copyToClipboard = () => {
    if (codeModal.code) {
      navigator.clipboard.writeText(codeModal.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 flex flex-col h-full shadow-sm relative">
      <h3 className="text-xl font-bold mb-6 text-gray-900 border-b border-gray-100 pb-4">Fleet Management & Driver Units</h3>

      {/* Registration Form */}
      <form onSubmit={handleCreateBus} className="mb-8 grid grid-cols-4 gap-4">
        <div className="col-span-1">
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Unit ID</label>
          <input
            type="text"
            className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 uppercase"
            value={busNumber}
            onChange={(e) => setBusNumber(e.target.value.toUpperCase())}
            required
            placeholder="KA-09-F-1234"
          />
        </div>
        <div className="col-span-1">
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Assignment</label>
          <select
            className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            value={assignedRoute}
            onChange={(e) => setAssignedRoute(e.target.value)}
          >
            <option value="">Unassigned</option>
            {routes.map((r) => (
              <option key={r._id} value={r._id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-1">
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Status</label>
          <select
            className="w-full bg-white border border-gray-300 text-gray-900 p-2.5 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="inactive">Offline</option>
            <option value="active">Active Track</option>
          </select>
        </div>
        <div className="col-span-1 flex items-end">
          <button
            type="submit"
            className="w-full bg-green-600 text-white font-bold px-4 py-2.5 rounded-md hover:bg-green-700 transition-colors cursor-pointer"
          >
            Register
          </button>
        </div>
      </form>

      {/* Vehicles Table with Driver Code Access */}
      <div className="flex-1 overflow-auto border border-gray-200 rounded-lg">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase">
            <tr>
              <th className="p-4 font-semibold">Unit ID</th>
              <th className="p-4 font-semibold">Route</th>
              <th className="p-4 font-semibold">Telemetry</th>
              <th className="p-4 font-semibold">Driver Code</th>
              <th className="p-4 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-gray-700">
            {buses.map((b) => (
              <tr key={b._id} className="hover:bg-gray-50 transition-colors">
                <td className="p-4 font-bold text-gray-900">{b.busNumber}</td>
                <td className="p-4 text-orange-600 font-semibold">
                  {b.assignedRoute ? b.assignedRoute.name : 'UNASSIGNED'}
                </td>
                <td className="p-4">
                  {b.status === 'active' ? (
                    <span className="inline-flex items-center gap-1.5 font-bold text-green-700">
                      <span className="w-2 h-2 rounded-full bg-green-500"></span>ACTIVE
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-bold text-gray-400">
                      <span className="w-2 h-2 rounded-full bg-gray-300"></span>OFFLINE
                    </span>
                  )}
                </td>
                {/* Driver Access Code Management Column */}
                <td className="p-4">
                  <div className="flex items-center gap-2">
                    {b.hasDriverCode ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-md">
                          <span className="w-1.5 h-1.5 bg-green-500 rounded-full"></span> Active
                        </span>
                        <button
                          onClick={() => handleGenerateCode(b)}
                          title="Generate new code (invalidates current code)"
                          className="text-xs font-semibold text-orange-600 hover:text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-2 py-1 rounded transition-colors cursor-pointer"
                        >
                          New Code
                        </button>
                        <button
                          onClick={() => handleRevokeCode(b)}
                          title="Revoke access"
                          className="text-xs font-semibold text-red-600 hover:text-red-800 bg-red-50 hover:bg-red-100 border border-red-200 px-2 py-1 rounded transition-colors cursor-pointer"
                        >
                          Revoke
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-xs font-semibold text-gray-400 mr-1">No Code</span>
                        <button
                          onClick={() => handleGenerateCode(b)}
                          className="text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 px-2.5 py-1 rounded shadow-xs transition-colors cursor-pointer"
                        >
                          + Generate Code
                        </button>
                      </>
                    )}
                  </div>
                </td>
                <td className="p-4 text-right">
                  <button
                    onClick={() => handleDelete(b._id)}
                    className="text-red-500 hover:text-red-600 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Decommission
                  </button>
                </td>
              </tr>
            ))}
            {buses.length === 0 && (
              <tr>
                <td colSpan="5" className="p-6 text-center text-gray-400 italic">
                  No vehicles in registry.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Driver Access Code Modal */}
      {codeModal.open && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-gray-200">
            <div className="text-center mb-5">
              <div className="w-12 h-12 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center text-2xl mx-auto mb-3">
                🔑
              </div>
              <h4 className="text-xl font-bold text-gray-900">Driver Access Code</h4>
              <p className="text-xs text-gray-500 mt-0.5">Assigned to vehicle: <strong>{codeModal.busNumber}</strong></p>
            </div>

            {/* Generated Code Display */}
            <div className="bg-gray-50 border-2 border-orange-500 rounded-xl p-4 text-center mb-4">
              <span className="text-3xl font-black font-mono tracking-widest text-gray-900">
                {codeModal.code}
              </span>
            </div>

            {/* Warning Message */}
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs p-3 rounded-lg mb-6 font-medium leading-relaxed">
              ⚠️ <strong>Important:</strong> This code will only be shown <strong>once</strong>. Please copy it immediately and securely provide it to the bus driver. It cannot be retrieved again from the database.
            </div>

            {/* Modal Actions */}
            <div className="flex gap-3">
              <button
                onClick={copyToClipboard}
                className="flex-1 h-12 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
              >
                {copied ? '✓ Copied to Clipboard!' : '📋 Copy Code'}
              </button>
              <button
                onClick={() => setCodeModal({ open: false, busNumber: '', code: '', busId: '' })}
                className="h-12 px-5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl cursor-pointer transition-colors"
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
