import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import RouteManager from '../components/RouteManager';
import BusManager from '../components/BusManager';
import AdminBookings from '../components/AdminBookings';
import AdminFleetTelemetry from '../components/AdminFleetTelemetry';
import AdminReplayPanel from '../components/AdminReplayPanel';
import AdminMLScaffold from '../components/AdminMLScaffold';
import AdminAlerts from '../components/AdminAlerts';
import AdminFleetDashboard from '../components/AdminFleetDashboard';
import AdminDriverAssignment from '../components/AdminDriverAssignment';
import AdminDataExport from '../components/AdminDataExport';
import AdminMonitoringAlerts from '../components/AdminMonitoringAlerts';
import InstallButton from '../components/InstallButton';
import LanguageToggle from '../components/LanguageToggle';
import { useLanguage } from '../context/LanguageContext';

class TabErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("Dashboard tab render error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-center text-red-700">
          <p className="font-bold text-base mb-1">Failed to display this view</p>
          <p className="text-xs text-red-600 mb-4">{this.state.error?.message || 'Unknown render error'}</p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="px-4 py-2 bg-red-600 text-white rounded-lg text-xs font-semibold hover:bg-red-700 transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

function AdminDashboard() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [token, setToken] = useState(null);
  const [activeTab, setActiveTab] = useState('fleet');
  const [routes, setRoutes] = useState([]);
  const [openAlertsCount, setOpenAlertsCount] = useState(0);

  useEffect(() => {
    fetch(`${API_BASE}/api/public/routes`)
      .then(res => res.json())
      .then(data => setRoutes(data))
      .catch(console.error);
  }, []);

  useEffect(() => {
    const storedToken = localStorage.getItem('adminToken');
    if (!storedToken) {
      navigate('/admin/login');
    } else {
      setToken(storedToken);
      setIsAuthenticated(true);
    }
  }, [navigate]);

  useEffect(() => {
    const handleAuthExpired = (e) => {
      if (e?.detail?.status === 401) {
        localStorage.removeItem('adminToken');
        navigate('/admin/login?expired=true');
      }
    };
    window.addEventListener('admin_auth_expired', handleAuthExpired);
    return () => window.removeEventListener('admin_auth_expired', handleAuthExpired);
  }, [navigate]);

  // Fetch open alerts count & listen for live socket count updates
  useEffect(() => {
    if (!token) return;

    const fetchCount = () => {
      fetch(`${API_BASE}/api/admin/monitoring/alerts?status=open`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(r => r.json())
        .then(data => {
          if (Array.isArray(data.alerts)) {
            setOpenAlertsCount(data.alerts.length);
          }
        })
        .catch(() => {});
    };

    fetchCount();

    const socket = io(API_BASE, {
      auth: { token: `Bearer ${token}` }
    });

    socket.on('connect', () => {
      socket.emit('authenticate:admin', { token });
      fetchCount();
    });

    socket.on('alert:raised', (alert) => {
      if (alert?.status === 'open') {
        setOpenAlertsCount(prev => prev + 1);
      }
    });

    socket.on('alert:resolved', () => {
      fetchCount();
    });

    socket.on('alert:recovered', () => {
      fetchCount();
    });

    return () => {
      socket.disconnect();
    };
  }, [token]);

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    navigate('/admin/login');
  };

  if (!isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      {/* HEADER */}
      <div className="bg-white border-b border-orange-200 shadow-xs relative jali-pattern">
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex justify-between items-center relative z-10 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-40 sm:w-44 h-auto object-contain drop-shadow-xs" />
            <div className="ml-3 pl-3 border-l border-gray-200">
              <p className="text-gray-500 font-bold uppercase tracking-[0.18em] text-[11px]">Operations Console</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {openAlertsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('monitoring')}
                className="bg-red-600 hover:bg-red-700 text-white font-black px-2.5 py-1 text-xs rounded-full flex items-center gap-1.5 shadow-xs cursor-pointer animate-pulse transition-transform active:scale-95"
                title="View Active Driver Monitoring Alerts"
              >
                <span>🚨</span>
                <span>{openAlertsCount} Driver Alert{openAlertsCount !== 1 ? 's' : ''}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/')}
              className="text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 font-bold px-3 py-1.5 text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
              title="Open Live Mysuru Transit Map"
            >
              <span>🗺️</span>
              <span>Live Mysuru Map</span>
            </button>
            <InstallButton variant="header" />
            <LanguageToggle compact={true} />
            <button 
              type="button"
              onClick={handleLogout}
              className="text-gray-500 font-semibold px-3 py-1.5 text-xs hover:text-orange-600 transition-colors cursor-pointer border border-transparent hover:border-gray-200 rounded-lg"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>

      {/* MAIN CONTAINER */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 relative z-10">
        {/* TAB NAVIGATION */}
        <div className="flex gap-1.5 sm:gap-2 mb-6 flex-wrap items-center">
          <button 
            type="button"
            onClick={() => setActiveTab('map')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'map' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>🗺️</span>
            <span>Live Map</span>
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('fleet')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'fleet' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>🚍</span>
            <span>Fleet Operations</span>
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('monitoring')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'monitoring' ? 'bg-red-700 text-white shadow-md' : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>🚨</span>
            <span>Driver Alerts</span>
            {openAlertsCount > 0 && (
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${activeTab === 'monitoring' ? 'bg-white text-red-700' : 'bg-red-600 text-white'}`}>
                {openAlertsCount}
              </span>
            )}
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('drivers')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'drivers' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>👨‍✈️</span>
            <span>Drivers & Assignments</span>
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('export')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'export' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>📊</span>
            <span>Data Export & Archives</span>
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('routes')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'routes' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>🛣️</span>
            <span>Routes & Stops</span>
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('telemetry')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'telemetry' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>📡</span>
            <span>Telemetry & Trips</span>
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('bookings')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'bookings' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>🎟️</span>
            <span>Ticketing & Manifest</span>
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('alerts')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'alerts' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>📢</span>
            <span>Service Alerts</span>
          </button>
          <button 
            type="button"
            onClick={() => setActiveTab('ml')}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 select-none ${
              activeTab === 'ml' ? 'bg-gray-900 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 shadow-2xs'
            }`}
          >
            <span>🤖</span>
            <span>ML Scaffold</span>
          </button>
        </div>
        
        <TabErrorBoundary key={activeTab}>
          {/* TAB 0: LIVE MYSURU MAP */}
          {activeTab === 'map' && (
            <div className="w-full bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden flex flex-col h-[750px]">
              <div className="p-3.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-lg">🗺️</span>
                  <div>
                    <h2 className="text-sm font-bold text-gray-900">Live Mysuru Transit & Fleet Map</h2>
                    <p className="text-xs text-gray-500">Real-time bus tracking, routes, CBS depot, and passenger stops across Mysuru</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="px-3.5 py-1.5 bg-mysore-gold hover:bg-amber-400 text-gray-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
                  >
                    <span>↗</span>
                    <span>Open Fullscreen Map</span>
                  </button>
                </div>
              </div>
              <div className="flex-1 w-full h-full relative">
                <iframe
                  src="/"
                  title="Live Mysuru Map"
                  className="w-full h-full border-0"
                />
              </div>
            </div>
          )}

          {/* TAB 1: FLEET OPERATIONS DASHBOARD */}
          {activeTab === 'fleet' && (
            <div className="w-full">
              <AdminFleetDashboard
                token={token}
                onSwitchToDrivers={() => setActiveTab('drivers')}
                onSwitchToExport={() => setActiveTab('export')}
              />
            </div>
          )}

          {/* TAB: DRIVER MONITORING & COMPLIANCE ALERTS */}
          {activeTab === 'monitoring' && (
            <div className="w-full">
              <AdminMonitoringAlerts
                token={token}
                onLocateBus={() => setActiveTab('map')}
              />
            </div>
          )}

          {/* TAB 2: DRIVER ROSTER & ASSIGNMENTS */}
          {activeTab === 'drivers' && (
            <div className="w-full">
              <AdminDriverAssignment token={token} />
            </div>
          )}

          {/* TAB 3: DATA EXPORT & RESEARCH ARCHIVES */}
          {activeTab === 'export' && (
            <div className="w-full">
              <AdminDataExport token={token} />
            </div>
          )}

          {/* TAB 4: ROUTES & REPLAY */}
          {activeTab === 'routes' && (
            <div className="space-y-8">
              <AdminReplayPanel token={token} />
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
                <RouteManager token={token} />
                <BusManager token={token} />
              </div>
            </div>
          )}

          {/* TAB 5: TELEMETRY & TRIPS AUDIT */}
          {activeTab === 'telemetry' && (
            <div className="w-full">
              <AdminFleetTelemetry token={token} />
            </div>
          )}

          {/* TAB 6: TICKETING & FARES */}
          {activeTab === 'bookings' && (
            <div className="w-full">
              <AdminBookings token={token} />
            </div>
          )}

          {/* TAB 7: SERVICE ALERTS (PASSENGER ADVISORIES) */}
          {activeTab === 'alerts' && (
            <div className="w-full">
              <AdminAlerts routes={routes} token={token} />
            </div>
          )}

          {/* TAB 8: ML SCAFFOLD & GOVERNANCE */}
          {activeTab === 'ml' && (
            <div className="w-full">
              <AdminMLScaffold token={token} />
            </div>
          )}
        </TabErrorBoundary>
      </div>
    </div>
  );
}

export default AdminDashboard;
