import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('expired') === 'true') {
      setSessionExpiredNotice(true);
    }
  }, [location.search]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSessionExpiredNotice(false);

    try {
      const res = await fetch(`${API_BASE}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Authentication failed');
      
      localStorage.setItem('adminToken', data.token);
      navigate('/admin/dashboard');
    } catch (err) {
      if (err.message && (err.message.includes('Failed to fetch') || err.message.includes('NetworkError'))) {
        setError('Cannot connect to admin server. Please ensure the backend is running on port 5000.');
      } else {
        setError(err.message);
      }
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center font-sans p-4">
      <div className="bg-white border border-gray-200 p-10 rounded-xl shadow-sm w-full max-w-md relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="absolute inset-0 jali-pattern opacity-50 pointer-events-none"></div>
        <div className="mb-8 text-center border-b border-gray-100 pb-6 mt-4 relative z-10">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-56 h-auto object-contain mx-auto mb-4 drop-shadow-sm" />
          <p className="text-gray-500 font-bold uppercase tracking-widest text-[10px]">Operations Access</p>
        </div>
        
        {sessionExpiredNotice && (
          <div className="bg-amber-50 border border-amber-300 text-amber-800 px-4 py-3 rounded-md mb-6 text-xs font-semibold flex items-center gap-2">
            <span>⏳</span>
            <span>Your administrator session has expired for security. Please sign in again.</span>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md mb-6 text-sm font-medium">
            {error}
          </div>
        )}
        
        <form onSubmit={handleLogin}>
          <div className="mb-5">
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Email Address</label>
            <input 
              type="email" 
              className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500" 
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              required 
            />
          </div>
          <div className="mb-8">
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Password</label>
            <input 
              type="password" 
              className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              required 
            />
          </div>
          <button type="submit" className="w-full bg-gray-900 text-white font-bold py-3.5 rounded-lg hover:bg-gray-800 transition-colors cursor-pointer">
            Sign In
          </button>
        </form>
        <p className="mt-6 text-center text-sm font-medium text-gray-500">
          Need access? <a href="/admin/signup" className="text-orange-600 hover:text-orange-700">Register</a>
        </p>
        <div className="mt-8 text-center">
          <a href="/" className="text-gray-400 hover:text-gray-900 text-sm font-semibold transition-colors">&larr; Public Map</a>
        </div>
      </div>
    </div>
  );
}
