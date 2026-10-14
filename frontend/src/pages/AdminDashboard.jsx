import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import RouteManager from '../components/RouteManager';
import BusManager from '../components/BusManager';
import AdminBookings from '../components/AdminBookings';
import AdminFleetTelemetry from '../components/AdminFleetTelemetry';

function AdminDashboard() {
  const navigate = useNavigate();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [token, setToken] = useState(null);
  const [activeTab, setActiveTab] = useState('fleet');

  useEffect(() => {
    const storedToken = localStorage.getItem('adminToken');
    if (!storedToken) {
      navigate('/admin/login');
    } else {
      setToken(storedToken);
      setIsAuthenticated(true);
    }
  }, [navigate]);

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    navigate('/admin/login');
  };

  if (!isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <div className="bg-white border-b border-orange-200 pb-24 shadow-sm relative jali-pattern">
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="max-w-7xl mx-auto p-8 flex justify-between items-end relative z-10">
          <div className="flex items-center gap-4 mt-2">
            <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-56 h-auto object-contain drop-shadow-sm" />
            <div className="ml-4 pl-4 border-l border-gray-200">
              <p className="text-gray-500 font-bold uppercase tracking-[0.2em] text-xs">Operations Console</p>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className="text-gray-500 font-semibold px-4 py-2 text-sm hover:text-orange-600 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-8 -mt-16">
        <div className="flex gap-2 mb-8 flex-wrap">
          <button 
            onClick={() => setActiveTab('fleet')}
            className={`px-6 py-2.5 font-semibold text-sm rounded-lg transition-colors shadow-sm cursor-pointer ${activeTab === 'fleet' ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}
          >
            Fleet & Routes
          </button>
          <button 
            onClick={() => setActiveTab('telemetry')}
            className={`px-6 py-2.5 font-semibold text-sm rounded-lg transition-colors shadow-sm cursor-pointer ${activeTab === 'telemetry' ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}
          >
            📡 Live Telemetry & Trips
          </button>
          <button 
            onClick={() => setActiveTab('bookings')}
            className={`px-6 py-2.5 font-semibold text-sm rounded-lg transition-colors shadow-sm cursor-pointer ${activeTab === 'bookings' ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}
          >
            Ticketing & Reports
          </button>
        </div>
        
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
          {activeTab === 'fleet' && (
            <>
              <RouteManager token={token} />
              <BusManager token={token} />
            </>
          )}
          {activeTab === 'telemetry' && (
            <AdminFleetTelemetry token={token} />
          )}
          {activeTab === 'bookings' && (
            <AdminBookings token={token} />
          )}
        </div>
      </div>
    </div>
  );
}

export default AdminDashboard;
