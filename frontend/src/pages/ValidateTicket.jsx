import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import LanguageToggle from '../components/LanguageToggle';
import BottomNav from '../components/BottomNav';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function ValidateTicket() {
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const [searchParams] = useSearchParams();
  const initialCode = searchParams.get('code') || '';

  const [inputCode, setInputCode] = useState(initialCode);
  const [validatorName, setValidatorName] = useState('Conductor (Bus KA-09-F-1851)');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [recentScans, setRecentScans] = useState([]);
  const [sampleBookings, setSampleBookings] = useState([]);

  // Auto-validate if code was passed in URL query param
  useEffect(() => {
    if (initialCode) {
      handleValidate(initialCode);
    }
    fetchSampleBookings();
  }, [initialCode]);

  const fetchSampleBookings = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/bookings/admin`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('adminToken') || ''}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setSampleBookings(data.slice(0, 5));
      }
    } catch (e) {
      // Ignore admin fetch failure if not logged in
    }
  };

  const handleValidate = async (codeToValidate) => {
    const code = (codeToValidate || inputCode).trim().toUpperCase();
    if (!code) return;

    setLoading(true);
    setResult(null);

    try {
      const res = await fetch(`${API_BASE}/api/bookings/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          validatorName: validatorName || 'Bus Conductor'
        })
      });

      const data = await res.json();

      const scanRecord = {
        code,
        timestamp: new Date().toLocaleTimeString(),
        valid: data.valid,
        reason: data.reason || (data.valid ? 'ACCEPTED' : 'UNKNOWN'),
        passenger: data.booking?.passengerName || 'Unknown',
        from: data.booking?.boardingStop || '',
        to: data.booking?.destinationStop || '',
        seats: data.booking?.seats || 1,
        message: data.message
      };

      setResult({
        status: res.status,
        valid: data.valid,
        reason: data.reason,
        message: data.message,
        booking: data.booking,
        validatedAt: data.validatedAt,
        usedAt: data.usedAt,
        validatedBy: data.validatedBy
      });

      setRecentScans(prev => [scanRecord, ...prev.slice(0, 9)]);
    } catch (err) {
      setResult({
        status: 500,
        valid: false,
        reason: 'NETWORK_ERROR',
        message: `Validation request failed: ${err.message}`
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    handleValidate(inputCode);
  };

  return (
    <div className="min-h-screen bg-gray-50 font-sans flex flex-col text-gray-900 pb-20 md:pb-0">
      {/* Header */}
      <header
        className="bg-white border-b border-orange-200 px-4 sm:px-8 py-3 sm:py-4 flex justify-between items-center z-10 shadow-sm relative jali-pattern"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}
      >
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="flex items-center gap-2 sm:gap-3 relative z-10">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-32 sm:w-44 h-auto object-contain drop-shadow-sm" />
          <div className="ml-2 pl-2 sm:ml-3 sm:pl-3 border-l border-gray-300">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-orange-700 bg-orange-100 px-1.5 sm:px-2 py-0.5 rounded">
              Scanner
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 sm:gap-4 relative z-10">
          <nav className="hidden md:flex items-center gap-4 text-sm font-semibold text-gray-600">
            <button onClick={() => navigate('/')} className="hover:text-orange-600 transition-colors cursor-pointer">{t('nav_map')}</button>
            <button onClick={() => navigate('/routes')} className="hover:text-orange-600 transition-colors cursor-pointer">{t('nav_routes')}</button>
            <button onClick={() => navigate('/book')} className="hover:text-orange-600 transition-colors cursor-pointer">{t('nav_book')}</button>
            <button onClick={() => navigate('/my-booking')} className="hover:text-orange-600 transition-colors cursor-pointer">{t('nav_my_booking')}</button>
            <button onClick={() => navigate('/admin/login')} className="hover:text-orange-600 transition-colors text-xs bg-gray-100 px-3 py-1.5 rounded-lg border border-gray-200 cursor-pointer">{t('nav_operator')}</button>
          </nav>
          <LanguageToggle compact={true} />
        </div>
      </header>

      {/* Main Container */}
      <div className="max-w-4xl mx-auto w-full p-6 space-y-6 flex-1">
        {/* Title Card */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <span>🎟️ Ticket Validation & Boarding Inspector</span>
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Scan passenger QR code or enter 6-character ticket reference code to verify authenticity and mark ticket as used.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-xl p-2.5">
            <span className="text-xs font-semibold text-gray-500">Validator:</span>
            <input
              type="text"
              value={validatorName}
              onChange={(e) => setValidatorName(e.target.value)}
              className="text-xs font-medium bg-white border border-gray-300 rounded px-2 py-1 text-gray-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
              placeholder="Conductor Name / Bus ID"
            />
          </div>
        </div>

        {/* Input Form & Camera Scanner Mock */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-gray-200 space-y-4">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
              Enter or Scan Ticket Code
            </h2>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Ticket Reference Code or Scanned QR Payload
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inputCode}
                    onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                    placeholder="e.g. 8A3F29 or paste QR JSON"
                    className="flex-1 text-base font-mono font-bold tracking-wider uppercase p-3 rounded-xl border border-gray-300 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={loading || !inputCode.trim()}
                    className="px-6 py-3 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl shadow-md transition disabled:opacity-50 cursor-pointer flex items-center gap-2"
                  >
                    {loading ? 'Verifying...' : 'Validate Ticket'}
                  </button>
                </div>
              </div>
            </form>

            {/* Quick Helper / Sample code buttons */}
            <div className="pt-2 border-t border-gray-100">
              <span className="text-[11px] font-semibold text-gray-500 block mb-2">
                Quick Test Codes (Click to auto-fill & validate):
              </span>
              <div className="flex flex-wrap gap-2">
                {sampleBookings.map((b) => (
                  <button
                    key={b._id}
                    type="button"
                    onClick={() => {
                      setInputCode(b.referenceCode);
                      handleValidate(b.referenceCode);
                    }}
                    className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-lg border transition ${
                      b.status === 'booked'
                        ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                        : b.status === 'used'
                        ? 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100'
                        : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                    }`}
                  >
                    {b.referenceCode} ({b.status})
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Validation Rules Card */}
          <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              <span>🛡️ Conductor Rule Engine</span>
            </h3>
            <ul className="text-xs text-amber-950 space-y-2">
              <li className="flex items-start gap-2">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>First Scan:</strong> Marks ticket as <code className="bg-white/80 px-1 py-0.5 rounded font-mono">USED</code> with timestamp and allows passenger boarding.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-rose-600 font-bold">✕</span>
                <span><strong>Reused Ticket:</strong> Strictly <strong>REJECTED</strong>. Prevents duplicate passenger boarding.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-rose-600 font-bold">✕</span>
                <span><strong>Cancelled Ticket:</strong> Strictly <strong>REJECTED</strong>. Cancelled tickets are void.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-700 font-bold">ℹ</span>
                <span><strong>Seat Audit:</strong> Validates requested seats against bus capacity.</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Validation Result Banner (Big & Visual) */}
        {result && (
          <div className={`rounded-2xl p-6 shadow-lg border transition-all ${
            result.valid
              ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
              : result.reason === 'REUSED'
              ? 'bg-rose-50 border-rose-500 text-rose-950'
              : 'bg-amber-50 border-amber-400 text-amber-950'
          }`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-black/10">
              <div className="flex items-center gap-4">
                <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-3xl font-black shadow-sm ${
                  result.valid
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600 text-white'
                }`}>
                  {result.valid ? '✓' : '✕'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wider ${
                      result.valid
                        ? 'bg-emerald-200 text-emerald-900'
                        : 'bg-rose-200 text-rose-900'
                    }`}>
                      {result.valid ? 'BOARDING APPROVED' : `BOARDING REJECTED (${result.reason})`}
                    </span>
                  </div>
                  <h3 className="text-lg font-extrabold mt-0.5">
                    {result.message}
                  </h3>
                </div>
              </div>

              {result.booking && (
                <div className="text-right">
                  <span className="text-xs text-gray-500 font-medium">Ticket Code</span>
                  <div className="text-2xl font-mono font-black tracking-wider text-gray-900">
                    {result.booking.referenceCode}
                  </div>
                </div>
              )}
            </div>

            {/* Ticket Details Grid if Booking exists */}
            {result.booking && (
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="bg-white/80 rounded-xl p-3 border border-black/5">
                  <span className="text-gray-500 font-medium block mb-1">Passenger</span>
                  <span className="font-bold text-gray-900 text-sm block">{result.booking.passengerName}</span>
                  <span className="text-gray-400 font-mono text-[11px]">{result.booking.phoneNumber}</span>
                </div>

                <div className="bg-white/80 rounded-xl p-3 border border-black/5">
                  <span className="text-gray-500 font-medium block mb-1">Journey</span>
                  <span className="font-bold text-gray-900 block">{result.booking.boardingStop}</span>
                  <span className="text-gray-500">→ {result.booking.destinationStop}</span>
                </div>

                <div className="bg-white/80 rounded-xl p-3 border border-black/5">
                  <span className="text-gray-500 font-medium block mb-1">Seats & Fare</span>
                  <span className="font-bold text-gray-900 text-sm block">
                    {result.booking.seats} seat(s) • ₹{result.booking.totalFare}
                  </span>
                  <span className="text-gray-500">{result.booking.distanceKm} km</span>
                </div>

                <div className="bg-white/80 rounded-xl p-3 border border-black/5">
                  <span className="text-gray-500 font-medium block mb-1">Payment Status</span>
                  <span className="font-bold text-emerald-700 block uppercase">
                    {result.booking.paymentStatus || 'PAID'}
                  </span>
                  <span className="text-[10px] text-gray-400">Mock Verified</span>
                </div>
              </div>
            )}

            {/* Reused Ticket Alert Box */}
            {result.reason === 'REUSED' && (
              <div className="mt-4 p-3.5 bg-rose-100 rounded-xl border border-rose-300 text-rose-900 text-xs flex items-center justify-between">
                <span>
                  <strong>Audit Warning: </strong>
                  This ticket was already marked as used {result.usedAt ? `on ${new Date(result.usedAt).toLocaleString()}` : ''}
                  {result.validatedBy ? ` by ${result.validatedBy}` : ''}.
                </span>
                <span className="font-black uppercase text-rose-700">Do Not Board</span>
              </div>
            )}
          </div>
        )}

        {/* Scan Log of Current Session */}
        {recentScans.length > 0 && (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4">
              Recent Scans in Current Shift
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-100 text-gray-600 font-semibold uppercase text-[10px]">
                    <th className="py-2.5 px-3">Time</th>
                    <th className="py-2.5 px-3">Code</th>
                    <th className="py-2.5 px-3">Passenger</th>
                    <th className="py-2.5 px-3">From → To</th>
                    <th className="py-2.5 px-3">Seats</th>
                    <th className="py-2.5 px-3">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {recentScans.map((scan, i) => (
                    <tr key={i} className="hover:bg-gray-50/50">
                      <td className="py-2 px-3 text-gray-500 font-mono">{scan.timestamp}</td>
                      <td className="py-2 px-3 font-mono font-bold text-gray-900">{scan.code}</td>
                      <td className="py-2 px-3 font-medium text-gray-900">{scan.passenger}</td>
                      <td className="py-2 px-3 text-gray-600">{scan.from} → {scan.to}</td>
                      <td className="py-2 px-3 text-gray-700">{scan.seats}</td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          scan.valid
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}>
                          {scan.valid ? 'VALID' : scan.reason}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      <BottomNav />
    </div>
  );
}
