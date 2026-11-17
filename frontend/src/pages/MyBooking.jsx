import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import LanguageToggle from '../components/LanguageToggle';
import BottomNav from '../components/BottomNav';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function MyBooking() {
  const [referenceCode, setReferenceCode] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [cancelMessage, setCancelMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { language, t } = useLanguage();

  const handleLookup = async (e) => {
    e.preventDefault();
    setError('');
    setCancelMessage('');
    setBooking(null);
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/api/bookings/public/lookup?referenceCode=${referenceCode.trim().toUpperCase()}&phoneNumber=${phoneNumber.trim()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to find booking');
      setBooking(data);
    } catch (err) {
      if (err.message && (err.message.includes('Failed to fetch') || err.message.includes('NetworkError'))) {
        setError('Transit Server Connection Failed: Unable to contact dispatch server. Please check your network or try again in a moment.');
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('Are you sure you want to cancel this ticket?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/bookings/public/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referenceCode: booking.referenceCode, phoneNumber: phoneNumber.trim() || booking.phoneNumber })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to cancel');
      setCancelMessage('Ticket cancelled successfully.');
      setBooking({ ...booking, status: 'cancelled' });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 font-sans flex flex-col text-gray-900 pb-20 md:pb-0">
      <header
        className="bg-white border-b border-orange-200 px-4 sm:px-8 py-3 sm:py-4 flex justify-between items-center z-10 shadow-sm relative jali-pattern"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}
      >
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="flex items-center gap-3 relative z-10">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-36 sm:w-48 h-auto object-contain drop-shadow-sm" />
        </div>
        <div className="flex items-center gap-3 sm:gap-4 relative z-10">
          <nav className="hidden md:flex gap-4 sm:gap-6 text-sm font-semibold text-gray-600 items-center">
            <button onClick={() => navigate('/')} className="hover:text-orange-600 transition-colors cursor-pointer">{t('nav_map')}</button>
            <button onClick={() => navigate('/routes')} className="hover:text-orange-600 transition-colors cursor-pointer">{t('nav_routes')}</button>
            <button onClick={() => navigate('/book')} className="hover:text-orange-600 transition-colors cursor-pointer">{t('nav_book')}</button>
            <button className="text-orange-600 font-bold cursor-default">{t('nav_my_booking')}</button>
            <button onClick={() => navigate('/validate')} className="text-orange-600 bg-orange-50 px-3 py-1 rounded-lg border border-orange-200 hover:bg-orange-100 transition-colors text-xs font-bold cursor-pointer">
              {t('nav_validate')}
            </button>
            <button onClick={() => navigate('/admin/login')} className="hover:text-orange-600 transition-colors text-xs bg-gray-100 px-3 py-1.5 rounded-lg border border-gray-200 cursor-pointer">
              {t('nav_operator')}
            </button>
          </nav>
          <LanguageToggle compact={true} />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="bg-white border border-gray-200 p-8 rounded-2xl max-w-lg w-full shadow-md space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Lookup Ticket</h2>
            <p className="text-xs text-gray-500 mt-1">Enter your 6-character reference code and phone number to retrieve your QR boarding pass.</p>
          </div>
          
          {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-medium">{error}</div>}
          {cancelMessage && <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-xl text-sm font-medium">{cancelMessage}</div>}

          {!booking ? (
            <form onSubmit={handleLookup} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">Reference Code</label>
                <input 
                  type="text" 
                  className="w-full bg-white border border-gray-300 rounded-xl p-3 text-gray-900 font-mono text-base font-bold uppercase focus:outline-none focus:ring-2 focus:ring-orange-500" 
                  placeholder="e.g. A1B2C3"
                  value={referenceCode}
                  onChange={e => setReferenceCode(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">Phone Number</label>
                <input 
                  type="tel" 
                  className="w-full bg-white border border-gray-300 rounded-xl p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono" 
                  placeholder="e.g. 9876543210"
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  required
                />
              </div>
              <button 
                type="submit" 
                disabled={loading}
                className="w-full bg-orange-600 text-white font-bold py-3.5 rounded-xl hover:bg-orange-700 transition-colors text-base shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Finding Ticket...' : 'Retrieve Ticket & QR Code'}
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Boarding Pass Card */}
              <div className="bg-gradient-to-b from-gray-50 to-white border-2 border-gray-200 rounded-2xl p-6 shadow-sm text-center relative overflow-hidden">
                <div className={`inline-block px-3 py-1 text-xs font-black rounded-full uppercase tracking-wider mb-3 ${
                  booking.status === 'booked' 
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                    : booking.status === 'used'
                    ? 'bg-blue-100 text-blue-800 border border-blue-300'
                    : 'bg-rose-100 text-rose-800 border border-rose-300'
                }`}>
                  {booking.status === 'booked' ? '🟢 READY FOR BOARDING' : booking.status === 'used' ? '🟣 VALIDATED & USED' : '🔴 CANCELLED'}
                </div>

                {/* QR Code */}
                {booking.qrCodeDataUrl && (
                  <div className="my-3 flex justify-center">
                    <img 
                      src={booking.qrCodeDataUrl} 
                      alt="Ticket QR Code"
                      className="w-44 h-44 rounded-xl border border-gray-300 p-2 bg-white shadow-sm object-contain"
                    />
                  </div>
                )}

                <div className="mb-4">
                  <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest">Reference Code</div>
                  <div className="text-3xl font-mono text-gray-900 font-extrabold tracking-wider">{booking.referenceCode}</div>
                </div>

                {/* Details Breakdown */}
                <div className="text-left text-xs space-y-2 border-t border-gray-200 pt-3 text-gray-700">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Passenger:</span>
                    <span className="font-bold text-gray-900">{booking.passengerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Route:</span>
                    <span className="font-bold text-gray-900">{booking.route?.displayName || booking.route?.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Journey:</span>
                    <span className="font-semibold text-gray-900">{booking.boardingStop} → {booking.destinationStop}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Distance & Seats:</span>
                    <span className="font-medium text-gray-900">{booking.distanceKm || '—'} km • {booking.seats} seat(s)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Total Fare:</span>
                    <span className="font-bold text-emerald-700 text-sm">₹{booking.totalFare || '—'}</span>
                  </div>
                  {booking.usedAt && (
                    <div className="flex justify-between text-blue-900 bg-blue-50 p-2 rounded-lg border border-blue-200 text-[11px]">
                      <span>Boarded At:</span>
                      <span className="font-bold">{new Date(booking.usedAt).toLocaleString()} ({booking.validatedBy || 'Conductor'})</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="space-y-2.5">
                <button 
                  onClick={() => navigate(`/validate?code=${booking.referenceCode}`)}
                  className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-2.5 rounded-xl transition text-xs shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>🎟️</span>
                  <span>Test Conductor Validation Page</span>
                </button>

                <div className="flex gap-3">
                  <button 
                    onClick={() => { setBooking(null); setReferenceCode(''); setPhoneNumber(''); }} 
                    className="flex-1 bg-white border border-gray-300 text-gray-700 font-semibold py-2.5 rounded-xl hover:bg-gray-50 transition text-xs cursor-pointer"
                  >
                    Lookup Another
                  </button>

                  {booking.status === 'booked' && (
                    <button 
                      onClick={handleCancel} 
                      className="flex-1 bg-rose-600 text-white font-semibold py-2.5 rounded-xl hover:bg-rose-700 transition text-xs cursor-pointer"
                    >
                      Cancel Ticket
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
