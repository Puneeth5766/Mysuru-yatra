import React, { useState, useEffect, useCallback, useMemo } from 'react';
import QRCode from 'qrcode';
import { useLanguage } from '../context/LanguageContext';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function AdminDriverAssignment({ token }) {
  const { t } = useLanguage();
  const [drivers, setDrivers] = useState([]);
  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState('');
  const [shiftFilter, setShiftFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [createModal, setCreateModal] = useState(false);
  const [editDriver, setEditDriver] = useState(null);
  const [assignModal, setAssignModal] = useState({ open: false, driver: null, busId: '' });
  const [codeModal, setCodeModal] = useState({ open: false, driver: null, busNumber: '', code: '', qrUrl: '' });
  const [copied, setCopied] = useState(false);

  // Form State for Create/Edit
  const [formData, setFormData] = useState({
    name: '',
    nameKannada: '',
    badgeNumber: '',
    phone: '',
    licenseNumber: '',
    shift: 'general',
    status: 'available',
    experienceYears: 5,
    emergencyContact: '',
    notes: ''
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [driversRes, busesRes, routesRes] = await Promise.all([
        fetch(`${API_BASE}/api/admin/drivers`, { headers }),
        fetch(`${API_BASE}/api/buses`, { headers }),
        fetch(`${API_BASE}/api/routes`, { headers })
      ]);

      if (driversRes.ok) setDrivers(await driversRes.json());
      if (busesRes.ok) setBuses(await busesRes.json());
      if (routesRes.ok) setRoutes(await routesRes.json());
    } catch (err) {
      console.error('Error loading drivers:', err);
      setError('Failed to fetch driver roster from server.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // KPIs
  const stats = useMemo(() => {
    const total = drivers.length;
    const assigned = drivers.filter(d => d.assignedBus).length;
    const available = drivers.filter(d => d.status === 'available').length;
    const onDuty = drivers.filter(d => d.status === 'on-duty' || d.status === 'assigned').length;
    const offDuty = drivers.filter(d => d.status === 'off-duty').length;
    return { total, assigned, available, onDuty, offDuty };
  }, [drivers]);

  // Filtered List
  const filteredDrivers = useMemo(() => {
    return drivers.filter((d) => {
      if (statusFilter && d.status !== statusFilter) return false;
      if (shiftFilter && d.shift !== shiftFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const name = (d.name || '').toLowerCase();
        const nameKn = (d.nameKannada || '').toLowerCase();
        const badge = (d.badgeNumber || '').toLowerCase();
        const phone = (d.phone || '').toLowerCase();
        const busNum = (d.assignedBus?.busNumber || '').toLowerCase();
        if (!name.includes(q) && !nameKn.includes(q) && !badge.includes(q) && !phone.includes(q) && !busNum.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [drivers, statusFilter, shiftFilter, searchQuery]);

  // Create Driver
  const handleCreateDriver = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to create driver');

      setSuccess(`Driver ${data.name} (${data.badgeNumber}) registered successfully.`);
      setCreateModal(false);
      setFormData({
        name: '',
        nameKannada: '',
        badgeNumber: '',
        phone: '',
        licenseNumber: '',
        shift: 'general',
        status: 'available',
        experienceYears: 5,
        emergencyContact: '',
        notes: ''
      });
      fetchData();
    } catch (err) {
      setError(err.message);
    }
  };

  // Edit Driver Submit
  const handleUpdateDriver = async (e) => {
    e.preventDefault();
    if (!editDriver) return;

    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers/${editDriver._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(editDriver)
      });

      if (res.ok) {
        setSuccess('Driver information updated.');
        setEditDriver(null);
        fetchData();
      } else {
        const data = await res.json();
        alert(data.message || 'Failed to update driver');
      }
    } catch (err) {
      alert(`Error updating driver: ${err.message}`);
    }
  };

  // Delete Driver
  const handleDeleteDriver = async (id, name, badge) => {
    if (!window.confirm(`Decommission driver ${name} (${badge})? Any bus pairing will be removed.`)) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setSuccess(`Driver ${name} deleted.`);
        fetchData();
      }
    } catch (err) {
      alert(`Failed to delete driver: ${err.message}`);
    }
  };

  // Assign Driver to Bus
  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignModal.driver || !assignModal.busId) return;

    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          driverId: assignModal.driver._id,
          busId: assignModal.busId
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Assignment failed');

      setSuccess(data.message);
      setAssignModal({ open: false, driver: null, busId: '' });
      fetchData();
    } catch (err) {
      alert(err.message);
    }
  };

  // Unassign Driver
  const handleUnassign = async (driver) => {
    if (!window.confirm(`Unassign ${driver.name} from Bus ${driver.assignedBus?.busNumber}?`)) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers/unassign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ driverId: driver._id })
      });
      if (res.ok) {
        setSuccess(`Driver ${driver.name} is now unassigned and available.`);
        fetchData();
      }
    } catch (err) {
      alert(`Unassignment error: ${err.message}`);
    }
  };

  // Generate Driver Access Code for assigned bus
  const handleGenerateCodeForDriver = async (driver) => {
    if (!driver.assignedBus) {
      alert('This driver does not currently have an assigned vehicle.');
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/buses/${driver.assignedBus._id}/driver-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to generate code');

      const driverUrl = `${window.location.origin}/driver?bus=${encodeURIComponent(driver.assignedBus.busNumber)}&code=${encodeURIComponent(data.driverCode)}`;
      const qrDataUrl = await QRCode.toDataURL(driverUrl, {
        width: 260,
        margin: 2,
        color: { dark: '#111827', light: '#ffffff' }
      });

      setCodeModal({
        open: true,
        driver,
        busNumber: driver.assignedBus.busNumber,
        code: data.driverCode,
        qrUrl: qrDataUrl
      });
      fetchData();
    } catch (err) {
      alert(`Error generating code: ${err.message}`);
    }
  };

  const copyCode = () => {
    if (codeModal.code) {
      navigator.clipboard.writeText(codeModal.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="space-y-6">
      {/* HEADER BAR */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h2 className="text-xl font-black text-gray-900 flex items-center gap-2">
            <span>👨‍✈️</span>
            <span>{t('admin_drivers_title')}</span>
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            {t('admin_drivers_desc')}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setCreateModal(true)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition shadow-sm cursor-pointer flex items-center gap-1.5"
          >
            <span>+</span>
            <span>Add New Driver</span>
          </button>
          <a
            href={`${API_BASE}/api/admin/export/drivers?format=csv`}
            download
            className="px-3.5 py-2 bg-white hover:bg-gray-50 text-gray-700 font-bold rounded-xl text-xs border border-gray-200 transition shadow-xs cursor-pointer flex items-center gap-1.5"
          >
            <span>📥</span>
            <span>Export Roster CSV</span>
          </a>
          <button
            onClick={fetchData}
            className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition cursor-pointer"
            title="Refresh Roster"
          >
            ↻
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold">
          ⚠️ {error}
        </div>
      )}

      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
          ✓ {success}
        </div>
      )}

      {/* KPI METRIC CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-gray-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Total Drivers</div>
          <div className="text-2xl font-black text-gray-900 font-mono">{stats.total}</div>
          <div className="text-[10px] text-gray-400 mt-0.5">Enrolled Roster</div>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider mb-1">Assigned to Bus</div>
          <div className="text-2xl font-black text-emerald-900 font-mono">{stats.assigned}</div>
          <div className="text-[10px] text-emerald-700 mt-0.5">Active Unit Pairings</div>
        </div>

        <div className="bg-sky-50 border border-sky-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-sky-800 uppercase tracking-wider mb-1">Available</div>
          <div className="text-2xl font-black text-sky-900 font-mono">{stats.available}</div>
          <div className="text-[10px] text-sky-700 mt-0.5">Ready for Assignment</div>
        </div>

        <div className="bg-purple-50 border border-purple-200 p-4 rounded-xl shadow-xs">
          <div className="text-[11px] font-bold text-purple-800 uppercase tracking-wider mb-1">On Duty Shifts</div>
          <div className="text-2xl font-black text-purple-900 font-mono">{stats.onDuty}</div>
          <div className="text-[10px] text-purple-700 mt-0.5">Morning & General</div>
        </div>

        <div className="bg-gray-100 border border-gray-300 p-4 rounded-xl shadow-xs col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1">Off Duty / Rest</div>
          <div className="text-2xl font-black text-gray-700 font-mono">{stats.offDuty}</div>
          <div className="text-[10px] text-gray-500 mt-0.5">Scheduled Leave</div>
        </div>
      </div>

      {/* FILTER & SEARCH */}
      <div className="bg-white border border-gray-200 p-4 rounded-xl shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-gray-50 border border-gray-300 text-gray-900 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            <option value="">All Duty Statuses</option>
            <option value="available">Available (Unassigned)</option>
            <option value="assigned">Assigned to Vehicle</option>
            <option value="on-duty">On Duty</option>
            <option value="off-duty">Off Duty / Rest</option>
          </select>

          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            className="bg-gray-50 border border-gray-300 text-gray-900 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            <option value="">All Shifts</option>
            <option value="morning">Morning Shift (06:00 - 14:00)</option>
            <option value="general">General Shift (09:00 - 18:00)</option>
            <option value="evening">Evening Shift (14:00 - 22:00)</option>
            <option value="night">Night Shift (22:00 - 06:00)</option>
          </select>
        </div>

        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search driver by name, badge, or phone..."
            className="bg-gray-50 border border-gray-300 text-gray-900 text-xs rounded-lg pl-7 pr-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-500 w-full sm:w-64"
          />
          <span className="absolute left-2.5 top-2 text-gray-400 text-xs">🔍</span>
        </div>
      </div>

      {/* DRIVER ROSTER TABLE */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-bold uppercase text-[10px]">
              <tr>
                <th className="p-3.5">Badge & Driver</th>
                <th className="p-3.5">Phone & License</th>
                <th className="p-3.5">Shift Schedule</th>
                <th className="p-3.5">Duty Status</th>
                <th className="p-3.5">Assigned Vehicle</th>
                <th className="p-3.5">Driver Code</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {filteredDrivers.map((driver) => {
                const isAssigned = !!driver.assignedBus;

                return (
                  <tr key={driver._id} className="hover:bg-gray-50/70 transition-colors">
                    {/* Badge & Driver Name */}
                    <td className="p-3.5">
                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 rounded-lg bg-orange-100 text-orange-700 font-black text-xs flex items-center justify-center font-mono">
                          {driver.badgeNumber.slice(-3)}
                        </span>
                        <div>
                          <div className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
                            <span>{driver.name}</span>
                            {driver.nameKannada && (
                              <span className="text-[11px] font-normal text-gray-500">
                                ({driver.nameKannada})
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-gray-500 font-mono font-bold">
                            Badge: {driver.badgeNumber}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Phone & License */}
                    <td className="p-3.5">
                      <div className="font-mono text-gray-900 font-semibold">{driver.phone}</div>
                      <div className="text-[10px] text-gray-400 font-mono">
                        Lic: {driver.licenseNumber || 'Verified KSRTC'}
                      </div>
                    </td>

                    {/* Shift */}
                    <td className="p-3.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold capitalize text-gray-800 bg-gray-100 px-2.5 py-0.5 rounded-md">
                        ⏰ {driver.shift} Shift
                      </span>
                      <div className="text-[10px] text-gray-400 mt-0.5">
                        {driver.experienceYears || 5} yrs experience
                      </div>
                    </td>

                    {/* Status */}
                    <td className="p-3.5">
                      {isAssigned ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                          Assigned
                        </span>
                      ) : driver.status === 'off-duty' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-full">
                          Off Duty
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                          Available
                        </span>
                      )}
                    </td>

                    {/* Assigned Vehicle */}
                    <td className="p-3.5">
                      {isAssigned ? (
                        <div className="flex items-center gap-2">
                          <div>
                            <div className="font-mono font-black text-gray-900 text-xs flex items-center gap-1">
                              <span>🚍</span>
                              <span>{driver.assignedBus.busNumber}</span>
                            </div>
                            <div className="text-[10px] text-orange-600 font-semibold">
                              {driver.assignedRoute?.name || 'On Corridor'}
                            </div>
                          </div>
                          <button
                            onClick={() => handleUnassign(driver)}
                            className="text-gray-400 hover:text-rose-600 text-[11px] p-1 cursor-pointer"
                            title="Unassign vehicle"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setAssignModal({ open: true, driver, busId: '' })}
                          className="text-[11px] font-bold text-orange-600 hover:text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
                        >
                          + Assign Bus
                        </button>
                      )}
                    </td>

                    {/* Driver Code Management */}
                    <td className="p-3.5">
                      {isAssigned ? (
                        <button
                          onClick={() => handleGenerateCodeForDriver(driver)}
                          className="text-[11px] font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 border border-gray-300 px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                        >
                          <span>🔑</span>
                          <span>Generate Code</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-gray-400 italic">Assign bus first</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="p-3.5 text-right space-x-2">
                      <button
                        onClick={() => setEditDriver(driver)}
                        className="text-gray-600 hover:text-orange-600 font-semibold text-[11px] transition cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDeleteDriver(driver._id, driver.name, driver.badgeNumber)}
                        className="text-gray-400 hover:text-rose-600 font-semibold text-[11px] transition cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredDrivers.length === 0 && !loading && (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-gray-400 italic">
                    No drivers found in roster matching filters.
                  </td>
                </tr>
              )}

              {loading && (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-gray-400">
                    Loading driver roster...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ASSIGN BUS MODAL */}
      {assignModal.open && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-gray-200 space-y-4">
            <h4 className="text-base font-black text-gray-900 flex items-center gap-2">
              <span>🚍</span>
              <span>Assign Vehicle to {assignModal.driver?.name}</span>
            </h4>

            <form onSubmit={handleAssignSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-gray-700 font-bold mb-1">Select Bus Unit</label>
                <select
                  value={assignModal.busId}
                  onChange={(e) => setAssignModal({ ...assignModal, busId: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                  required
                >
                  <option value="">-- Choose Bus Unit from Fleet --</option>
                  {buses.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.busNumber} — {b.assignedRoute?.name || 'Unassigned route'} [{b.status}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl transition cursor-pointer"
                >
                  Confirm Assignment
                </button>
                <button
                  type="button"
                  onClick={() => setAssignModal({ open: false, driver: null, busId: '' })}
                  className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE DRIVER MODAL */}
      {createModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-gray-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <h4 className="text-lg font-black text-gray-900 flex items-center gap-2">
              <span>👨‍✈️</span>
              <span>Register New Driver to Roster</span>
            </h4>

            <form onSubmit={handleCreateDriver} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-700 font-bold mb-1">Driver Name (English) *</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Ramesh Gowda"
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1">Driver Name (ಕನ್ನಡ)</label>
                  <input
                    type="text"
                    value={formData.nameKannada}
                    onChange={(e) => setFormData({ ...formData, nameKannada: e.target.value })}
                    placeholder="e.g. ರಮೇಶ್ ಗೌಡ"
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-700 font-bold mb-1">Badge Number / Employee ID *</label>
                  <input
                    type="text"
                    value={formData.badgeNumber}
                    onChange={(e) => setFormData({ ...formData, badgeNumber: e.target.value.toUpperCase() })}
                    placeholder="e.g. DRV-1006"
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 uppercase font-mono font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1">Phone Number *</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="e.g. +91 98450 12345"
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 font-mono focus:outline-none focus:ring-2 focus:ring-orange-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-700 font-bold mb-1">Driving License Number</label>
                  <input
                    type="text"
                    value={formData.licenseNumber}
                    onChange={(e) => setFormData({ ...formData, licenseNumber: e.target.value.toUpperCase() })}
                    placeholder="e.g. KA-09-2017-0034123"
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 font-mono text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1">Shift Schedule</label>
                  <select
                    value={formData.shift}
                    onChange={(e) => setFormData({ ...formData, shift: e.target.value })}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="morning">Morning Shift (06:00 - 14:00)</option>
                    <option value="general">General Shift (09:00 - 18:00)</option>
                    <option value="evening">Evening Shift (14:00 - 22:00)</option>
                    <option value="night">Night Shift (22:00 - 06:00)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-700 font-bold mb-1">Years of Experience</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    value={formData.experienceYears}
                    onChange={(e) => setFormData({ ...formData, experienceYears: e.target.value })}
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1">Emergency Contact</label>
                  <input
                    type="text"
                    value={formData.emergencyContact}
                    onChange={(e) => setFormData({ ...formData, emergencyContact: e.target.value })}
                    placeholder="+91 98450 54321"
                    className="w-full bg-white border border-gray-300 rounded-lg p-2.5 font-mono text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Notes / Route Specialization</label>
                <textarea
                  rows="2"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="e.g. Expert in Chamundi Hill ghat section driving"
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition cursor-pointer"
                >
                  Register Driver
                </button>
                <button
                  type="button"
                  onClick={() => setCreateModal(false)}
                  className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT DRIVER MODAL */}
      {editDriver && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-gray-200 space-y-4">
            <h4 className="text-base font-black text-gray-900 flex items-center gap-2">
              <span>✏️</span>
              <span>Edit Driver: {editDriver.name}</span>
            </h4>

            <form onSubmit={handleUpdateDriver} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-700 font-bold mb-1">Name</label>
                <input
                  type="text"
                  value={editDriver.name}
                  onChange={(e) => setEditDriver({ ...editDriver, name: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Phone</label>
                <input
                  type="text"
                  value={editDriver.phone}
                  onChange={(e) => setEditDriver({ ...editDriver, phone: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 font-mono focus:outline-none focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Shift</label>
                <select
                  value={editDriver.shift}
                  onChange={(e) => setEditDriver({ ...editDriver, shift: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="morning">Morning Shift</option>
                  <option value="general">General Shift</option>
                  <option value="evening">Evening Shift</option>
                  <option value="night">Night Shift</option>
                </select>
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Duty Status</label>
                <select
                  value={editDriver.status}
                  onChange={(e) => setEditDriver({ ...editDriver, status: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="available">Available</option>
                  <option value="assigned">Assigned</option>
                  <option value="on-duty">On Duty</option>
                  <option value="off-duty">Off Duty / Rest</option>
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl transition cursor-pointer"
                >
                  Update Driver
                </button>
                <button
                  type="button"
                  onClick={() => setEditDriver(null)}
                  className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DRIVER CODE MODAL WITH QR FOR PHONE */}
      {codeModal.open && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-gray-200 space-y-4">
            <div className="text-center">
              <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center text-2xl mx-auto mb-2">
                🔑
              </div>
              <h4 className="text-lg font-black text-gray-900">Driver Phone Access Code</h4>
              <p className="text-xs text-gray-500">
                Driver: <strong>{codeModal.driver?.name}</strong> • Bus: <strong>{codeModal.busNumber}</strong>
              </p>
            </div>

            <div className="bg-gray-50 border-2 border-orange-500 rounded-xl p-3 text-center">
              <div className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-0.5">Access Code</div>
              <div className="text-3xl font-black font-mono tracking-widest text-gray-900">
                {codeModal.code}
              </div>
            </div>

            {codeModal.qrUrl && (
              <div className="bg-gray-50 rounded-xl p-3 border border-gray-200 text-center">
                <div className="text-[11px] font-bold text-gray-700 mb-2">
                  📱 Scan on Driver's Phone to Auto-Login
                </div>
                <div className="flex justify-center">
                  <img
                    src={codeModal.qrUrl}
                    alt="Driver Login QR Code"
                    className="w-44 h-44 rounded-lg border border-gray-300 p-1 bg-white shadow-xs"
                  />
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={copyCode}
                className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl text-xs transition shadow-sm cursor-pointer"
              >
                {copied ? '✓ Copied Code!' : '📋 Copy Code'}
              </button>
              <button
                onClick={() => setCodeModal({ open: false, driver: null, busNumber: '', code: '', qrUrl: '' })}
                className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
