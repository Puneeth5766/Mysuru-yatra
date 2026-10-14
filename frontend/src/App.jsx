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

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<PassengerMap />} />
        <Route path="/routes" element={<RouteInfo />} />
        <Route path="/book" element={<BookTicket />} />
        <Route path="/my-booking" element={<MyBooking />} />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin/signup" element={<AdminSignup />} />
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
        <Route path="/driver" element={<DriverPage />} />
        {/* Redirect unknown routes */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}

export default App;
