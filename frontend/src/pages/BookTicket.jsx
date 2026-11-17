import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import LanguageToggle from '../components/LanguageToggle';
import BottomNav from '../components/BottomNav';
import NetworkErrorState from '../components/NetworkErrorState';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function BookTicket() {
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [boardingStop, setBoardingStop] = useState('');
  const [destinationStop, setDestinationStop] = useState('');
  const [passengerName, setPassengerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [seats, setSeats] = useState(1);
  
  // WP6: Fare & Capacity State
  const [fareQuote, setFareQuote] = useState(null);
  const [seatAvailability, setSeatAvailability] = useState(null);
  const [loadingFare, setLoadingFare] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('mock_test_upi');
  const [simulateFailure, setSimulateFailure] = useState(false);

  // Completed booking state
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  
  const navigate = useNavigate();
  const location = useLocation();
  const { language, t, getStopName } = useLanguage();

  const [networkError, setNetworkError] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);

  const loadRoutes = () => {
    setIsRetrying(true);
    const params = new URLSearchParams(location.search);
    const qRouteId = params.get('routeId') || location.state?.routeId;
    const qBoardingStop = params.get('boardingStop');

    fetch(`${API_BASE}/api/public/routes`)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP error ${res.status}`);
        return res.json();
      })
      .then(data => {
        setRoutes(data);
        if (qRouteId) setSelectedRouteId(qRouteId);
        if (qBoardingStop) setBoardingStop(decodeURIComponent(qBoardingStop));
        setNetworkError(false);
      })
      .catch(err => {
        console.error('Error fetching routes:', err);
        setNetworkError(true);
      })
      .finally(() => setIsRetrying(false));
  };

  useEffect(() => {
    loadRoutes();
  }, [location.search, location.state]);

  const selectedRoute = routes.find(r => r._id === selectedRouteId);
  const stops = selectedRoute ? selectedRoute.stops : [];
  const boardingIndex = stops.findIndex(s => s.name === boardingStop);
  const validDestinationStops = boardingIndex !== -1 ? stops.slice(boardingIndex + 1) : stops;

  // Fetch Seat Availability when route changes
  useEffect(() => {
    if (!selectedRouteId) {
      setSeatAvailability(null);
      return;
    }
    fetch(`${API_BASE}/api/bookings/public/seat-availability?routeId=${selectedRouteId}`)
      .then(res => res.json())
      .then(data => setSeatAvailability(data))
      .catch(err => console.error('Error fetching seats:', err));
  }, [selectedRouteId]);

  // Fetch Fare Quote whenever stops or seat count changes
  useEffect(() => {
    if (!selectedRouteId || !boardingStop || !destinationStop) {
      setFareQuote(null);
      return;
    }

    setLoadingFare(true);
    fetch(`${API_BASE}/api/bookings/public/fare-quote?routeId=${selectedRouteId}&boardingStop=${encodeURIComponent(boardingStop)}&destinationStop=${encodeURIComponent(destinationStop)}&seats=${seats}`)
      .then(res => res.json())
      .then(data => {
        setFareQuote(data);
      })
      .catch(err => console.error('Error fetching fare quote:', err))
      .finally(() => setLoadingFare(false));
  }, [selectedRouteId, boardingStop, destinationStop, seats]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    if (boardingIndex === -1 || validDestinationStops.findIndex(s => s.name === destinationStop) === -1) {
      setError('Please select valid boarding and destination stops in chronological order.');
      return;
    }

    if (seatAvailability && seats > seatAvailability.availableSeats) {
      setError(`Cannot book ${seats} seat(s). Only ${seatAvailability.availableSeats} seat(s) remaining.`);
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch(`${API_BASE}/api/bookings/public`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route: selectedRouteId,
          boardingStop,
          destinationStop,
          passengerName,
          phoneNumber,
          seats,
          paymentMethod,
          simulateFailure
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to book ticket');
      
      setConfirmedBooking(data.booking);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // --- CONFIRMED DIGITAL BOARDING PASS WITH QR CODE ---
  if (confirmedBooking) {
    return (
      <div className="min-h-screen bg-gray-50 font-sans flex flex-col items-center justify-center p-4 sm:p-6 pb-24 md:pb-6 text-gray-900">
        <div className="bg-white border border-gray-200 p-6 sm:p-8 max-w-lg w-full rounded-2xl shadow-xl text-center relative overflow-hidden">
          {/* Top Notch Ribbon */}
          <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-orange-500 via-amber-400 to-orange-600"></div>

          <div className="w-14 h-14 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4 text-emerald-600">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path>
            </svg>
          </div>

          <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-bold uppercase tracking-wider">
            Ticket Confirmed & Issued
          </span>

          <h2 className="text-xl font-bold text-gray-900 mt-2">Digital Boarding Pass</h2>
          <p className="text-xs text-gray-500 mb-6">Show this QR code or reference code to the conductor upon boarding.</p>
          
          {/* QR Code Container */}
          <div className="bg-gradient-to-b from-gray-50 to-white border-2 border-dashed border-gray-300 rounded-2xl p-6 mb-6 flex flex-col items-center">
            {confirmedBooking.qrCodeDataUrl ? (
              <img 
                src={confirmedBooking.qrCodeDataUrl} 
                alt="Ticket QR Code" 
                className="w-48 h-48 rounded-xl shadow-md border border-gray-200 object-contain p-2 bg-white"
              />
            ) : (
              <div className="w-48 h-48 bg-gray-100 rounded-xl flex items-center justify-center text-gray-400 text-xs">
                Generating QR...
              </div>
            )}
            
            <div className="mt-4 text-center">
              <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest">Reference Code</div>
              <div className="text-3xl font-mono text-gray-900 tracking-wider font-extrabold">{confirmedBooking.referenceCode}</div>
            </div>
          </div>

          {/* Ticket Details Breakdown */}
          <div className="bg-gray-50 rounded-xl p-4 text-left text-xs space-y-2 mb-6 border border-gray-200">
            <div className="flex justify-between border-b border-gray-200 pb-2">
              <span className="text-gray-500">Passenger:</span>
              <span className="font-bold text-gray-900">{confirmedBooking.passengerName}</span>
            </div>
            <div className="flex justify-between border-b border-gray-200 pb-2">
              <span className="text-gray-500">Journey:</span>
              <span className="font-semibold text-gray-800">{confirmedBooking.boardingStop} → {confirmedBooking.destinationStop}</span>
            </div>
            <div className="flex justify-between border-b border-gray-200 pb-2">
              <span className="text-gray-500">Distance & Seats:</span>
              <span className="font-semibold text-gray-800">{confirmedBooking.distanceKm} km • {confirmedBooking.seats} seat(s)</span>
            </div>
            <div className="flex justify-between border-b border-gray-200 pb-2">
              <span className="text-gray-500">Total Fare:</span>
              <span className="font-bold text-emerald-700 text-sm">₹{confirmedBooking.totalFare}</span>
            </div>
            <div className="flex justify-between items-center pt-1 text-[11px]">
              <span className="text-gray-500">Payment Status:</span>
              <span className="font-bold text-emerald-700 uppercase bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                {confirmedBooking.paymentStatus} (Mock Test)
              </span>
            </div>
          </div>
          
          {/* Quick Actions */}
          <div className="space-y-2.5">
            <button 
              onClick={() => navigate(`/validate?code=${confirmedBooking.referenceCode}`)}
              className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-3 rounded-xl transition cursor-pointer text-sm shadow-md flex items-center justify-center gap-2"
            >
              <span>🎟️</span>
              <span>Test Conductor Validation (Scan / Verify)</span>
            </button>

            <div className="flex gap-3">
              <button 
                onClick={() => navigate('/')} 
                className="flex-1 bg-white text-gray-700 font-semibold py-2.5 rounded-xl border border-gray-300 hover:bg-gray-50 transition text-xs cursor-pointer"
              >
                Live Map
              </button>
              <button 
                onClick={() => navigate('/my-booking')} 
                className="flex-1 bg-gray-900 text-white font-semibold py-2.5 rounded-xl hover:bg-black transition text-xs cursor-pointer"
              >
                Lookup Tickets
              </button>
            </div>
          </div>
        </div>
        <BottomNav />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 font-sans flex flex-col text-gray-900 pb-20 md:pb-0">
      {/* Navbar */}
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
            <button className="text-orange-600 font-bold cursor-default">{t('nav_book')}</button>
            <button onClick={() => navigate('/my-booking')} className="hover:text-orange-600 transition-colors cursor-pointer">{t('nav_my_booking')}</button>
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
        {networkError ? (
          <div className="max-w-xl w-full">
            <NetworkErrorState
              onRetry={loadRoutes}
              isRetrying={isRetrying}
              endpoint={`${API_BASE}/api/public/routes`}
            />
          </div>
        ) : (
        <div className="bg-white border border-gray-200 rounded-2xl p-8 max-w-2xl w-full shadow-md space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Book Bus Ticket</h2>
            <p className="text-xs text-gray-500 mt-1">
              Select stops to calculate distance-based fares, check live seating capacity, and simulate test payment.
            </p>
          </div>
          
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2">
              <span>⚠️</span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* 1. Route Selector & Capacity Indicator */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">Route</label>
                {seatAvailability && (
                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                    seatAvailability.availableSeats > 15
                      ? 'bg-emerald-100 text-emerald-800'
                      : seatAvailability.availableSeats > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}>
                    {seatAvailability.isFull ? '🔴 BUS FULL' : `💺 ${seatAvailability.availableSeats} / ${seatAvailability.totalCapacity} Seats Available`}
                  </span>
                )}
              </div>
              <select 
                className="w-full bg-white border border-gray-300 rounded-xl p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                value={selectedRouteId}
                onChange={e => { setSelectedRouteId(e.target.value); setBoardingStop(''); setDestinationStop(''); }}
                required
              >
                <option value="">Select a route</option>
                {routes.map(r => (
                  <option key={r._id} value={r._id}>
                    {r.displayName || r.name} {r.dataSource === 'real-depot' ? (r.stopsPending ? '— (Stops Pending)' : '— Real Depot Route') : `(${r.startPoint} - ${r.endPoint})`}
                  </option>
                ))}
              </select>
            </div>

            {selectedRoute?.dataSource === 'real-depot' && selectedRoute?.stopsPending && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 p-4 rounded-xl text-xs flex items-start gap-3">
                <span className="text-xl">🚏</span>
                <div>
                  <strong className="block font-bold">Stops are being added for this route</strong>
                  <p className="text-amber-700 mt-0.5 leading-relaxed">
                    This route is built from real bus depot GPS records. Passenger booking will open once verified stops are confirmed by operations.
                  </p>
                </div>
              </div>
            )}

            {/* 2. Boarding & Destination Stops */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">Boarding Stop</label>
                <select 
                  className="w-full bg-white border border-gray-300 rounded-xl p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:bg-gray-100 disabled:text-gray-400 cursor-pointer text-sm"
                  value={boardingStop}
                  onChange={e => { setBoardingStop(e.target.value); setDestinationStop(''); }}
                  disabled={!selectedRouteId || (selectedRoute?.dataSource === 'real-depot' && selectedRoute?.stopsPending)}
                  required
                >
                  <option value="">{selectedRoute?.stopsPending ? 'Stops pending' : (language === 'kn' ? 'ಹತ್ತುವ ನಿಲ್ದಾಣ ಆಯ್ಕೆಮಾಡಿ' : 'Select boarding stop')}</option>
                  {stops.slice(0, -1).map((s, i) => <option key={s.id || s._id || i} value={s.name}>{getStopName(s)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">{t('destination_stop')}</label>
                <select 
                  className="w-full bg-white border border-gray-300 rounded-xl p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:bg-gray-100 disabled:text-gray-400 cursor-pointer text-sm"
                  value={destinationStop}
                  onChange={e => setDestinationStop(e.target.value)}
                  disabled={!boardingStop || (selectedRoute?.dataSource === 'real-depot' && selectedRoute?.stopsPending)}
                  required
                >
                  <option value="">{selectedRoute?.stopsPending ? 'Stops pending' : (language === 'kn' ? 'ಇಳಿಯುವ ನಿಲ್ದಾಣ ಆಯ್ಕೆಮಾಡಿ' : 'Select destination stop')}</option>
                  {validDestinationStops.map((s, i) => <option key={s.id || s._id || i} value={s.name}>{getStopName(s)}</option>)}
                </select>
              </div>
            </div>

            {/* 3. Distance & Fare Quote Display */}
            {fareQuote && (
              <div className="bg-gradient-to-r from-orange-50 to-amber-50 rounded-xl p-4 border border-orange-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-[11px] font-bold text-orange-800 uppercase tracking-wider block">
                    Calculated Fare by Distance
                  </span>
                  <div className="text-gray-700 mt-1">
                    Corridor Distance: <strong className="text-gray-900 font-mono">{fareQuote.distanceKm} km</strong> • Base: ₹{fareQuote.baseFare}
                  </div>
                  <div className="text-gray-500 text-[11px]">
                    {fareQuote.breakdownText}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-gray-400 text-[10px] uppercase font-bold block">Total Amount</span>
                  <span className="text-2xl font-black text-orange-700 font-mono">₹{fareQuote.totalFare}</span>
                </div>
              </div>
            )}

            {/* 4. Passenger Details & Seat Count */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 pt-2 border-t border-gray-100">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">Passenger Name</label>
                <input 
                  type="text" 
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full bg-white border border-gray-300 rounded-xl p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 text-sm" 
                  value={passengerName}
                  onChange={e => setPassengerName(e.target.value)}
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">Phone Number</label>
                <input 
                  type="tel" 
                  placeholder="10-digit mobile"
                  className="w-full bg-white border border-gray-300 rounded-xl p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 text-sm font-mono" 
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  required
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">Seats</label>
                <input 
                  type="number" min="1" max={seatAvailability ? Math.min(10, seatAvailability.availableSeats) : 10}
                  className="w-full bg-white border border-gray-300 rounded-xl p-3 text-gray-900 text-center font-bold focus:outline-none focus:ring-2 focus:ring-orange-500 text-sm" 
                  value={seats}
                  onChange={e => setSeats(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* 5. Mock Payment Step (Clearly labelled as test) */}
            <div className="bg-amber-50/70 border border-amber-300/80 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <span>🧪</span>
                  <span>Mock Payment Simulator (Testing Only)</span>
                </span>
                <span className="text-[10px] font-bold bg-amber-200 text-amber-800 px-2 py-0.5 rounded">
                  NO REAL CHARGES
                </span>
              </div>
              <p className="text-xs text-amber-950 leading-relaxed">
                A real payment gateway is skipped per WP6 specifications. Test payment will simulate instant confirmation and issue your ticket QR code.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <label className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer text-xs transition ${
                  paymentMethod === 'mock_test_upi'
                    ? 'bg-amber-100/80 border-amber-500 font-bold text-amber-900'
                    : 'bg-white border-amber-200 text-gray-700'
                }`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="mock_test_upi"
                    checked={paymentMethod === 'mock_test_upi'}
                    onChange={() => setPaymentMethod('mock_test_upi')}
                    className="accent-amber-600"
                  />
                  <span>UPI Test (Mock)</span>
                </label>

                <label className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer text-xs transition ${
                  paymentMethod === 'cash_on_board'
                    ? 'bg-amber-100/80 border-amber-500 font-bold text-amber-900'
                    : 'bg-white border-amber-200 text-gray-700'
                }`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="cash_on_board"
                    checked={paymentMethod === 'cash_on_board'}
                    onChange={() => setPaymentMethod('cash_on_board')}
                    className="accent-amber-600"
                  />
                  <span>Cash on Board</span>
                </label>

                <label className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer text-xs transition ${
                  paymentMethod === 'mock_card'
                    ? 'bg-amber-100/80 border-amber-500 font-bold text-amber-900'
                    : 'bg-white border-amber-200 text-gray-700'
                }`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="mock_card"
                    checked={paymentMethod === 'mock_card'}
                    onChange={() => setPaymentMethod('mock_card')}
                    className="accent-amber-600"
                  />
                  <span>Test Card</span>
                </label>
              </div>

              {/* Simulation failure toggle for testing */}
              <div className="pt-2 border-t border-amber-200/60 flex items-center justify-between">
                <label className="text-[11px] text-amber-800 flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simulateFailure}
                    onChange={(e) => setSimulateFailure(e.target.checked)}
                    className="accent-rose-600"
                  />
                  <span>Simulate Payment Failure (Verify rejection handling)</span>
                </label>
              </div>
            </div>

            {/* Submit CTA */}
            {selectedRoute?.dataSource === 'real-depot' && selectedRoute?.stopsPending ? (
              <button
                type="button"
                disabled
                className="w-full bg-gray-200 text-gray-500 font-bold py-3.5 rounded-xl text-sm cursor-not-allowed"
              >
                Booking Unavailable — Stops Are Being Added
              </button>
            ) : seatAvailability && seatAvailability.isFull ? (
              <button
                type="button"
                disabled
                className="w-full bg-rose-200 text-rose-700 font-bold py-3.5 rounded-xl text-sm cursor-not-allowed"
              >
                Bus is at Full Capacity ({seatAvailability.totalCapacity} Seats Reserved)
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-3.5 rounded-xl transition text-base cursor-pointer shadow-md disabled:opacity-50"
              >
                {submitting ? 'Processing Test Payment...' : `Simulate Payment & Issue Ticket (₹${fareQuote?.totalFare || 0})`}
              </button>
            )}
          </form>
        </div>
        )}
      </div>
      <BottomNav />
    </div>
  );
}
