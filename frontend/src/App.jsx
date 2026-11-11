import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import PassengerMap from './pages/PassengerMap';
import RouteInfo from './pages/RouteInfo';
import BookTicket from './pages/BookTicket';
import MyBooking from './pages/MyBooking';
import AdminLogin from './pages/AdminLogin';
import AdminSignup from './pages/AdminSignup';
import AdminDashboard from './pages/AdminDashboard';
import DriverPage from './pages/DriverPage';
import ValidateTicket from './pages/ValidateTicket';
import { LanguageProvider } from './context/LanguageContext';
import NetworkStatusBanner from './components/NetworkStatusBanner';
import PWAReloadPrompt from './components/PWAReloadPrompt';
import OfflineFallback from './components/OfflineFallback';
import GlobalErrorBoundary from './components/GlobalErrorBoundary';

function App() {
  return (
    <GlobalErrorBoundary>
      <LanguageProvider>
        <Router>
          <NetworkStatusBanner />
          <PWAReloadPrompt />
          <Routes>
            <Route path="/" element={<PassengerMap />} />
            <Route path="/routes" element={<RouteInfo />} />
            <Route path="/book" element={<BookTicket />} />
            <Route path="/my-booking" element={<MyBooking />} />
            <Route path="/validate" element={<ValidateTicket />} />
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin/signup" element={<AdminSignup />} />
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
            <Route path="/operator" element={<Navigate to="/admin/login" replace />} />
            <Route path="/operator/login" element={<Navigate to="/admin/login" replace />} />
            <Route path="/operator/dashboard" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/driver" element={<DriverPage />} />
            <Route path="/offline" element={<OfflineFallback />} />
            {/* Redirect unknown routes */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Router>
      </LanguageProvider>
    </GlobalErrorBoundary>
  );
}

export default App;
