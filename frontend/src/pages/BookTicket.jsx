import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

export default function BookTicket() {
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [boardingStop, setBoardingStop] = useState('');
  const [destinationStop, setDestinationStop] = useState('');
  const [passengerName, setPassengerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [seats, setSeats] = useState(1);
  const [referenceCode, setReferenceCode] = useState(null);
  const [error, setError] = useState('');
  
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    fetch('http://localhost:5000/api/public/routes')
      .then(res => res.json())
      .then(data => {
        setRoutes(data);
        if (location.state?.routeId) setSelectedRouteId(location.state.routeId);
      })
      .catch(err => console.error('Error fetching routes:', err));
  }, [location.state]);

  const selectedRoute = routes.find(r => r._id === selectedRouteId);
  const stops = selectedRoute ? selectedRoute.stops : [];
  const boardingIndex = stops.findIndex(s => s.name === boardingStop);
  const validDestinationStops = boardingIndex !== -1 ? stops.slice(boardingIndex + 1) : stops;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    if (boardingIndex === -1 || validDestinationStops.findIndex(s => s.name === destinationStop) === -1) {
      setError('Please select valid boarding and destination stops in chronological order.');
      return;
    }

    try {
      const res = await fetch('http://localhost:5000/api/bookings/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: selectedRouteId, boardingStop, destinationStop, passengerName, phoneNumber, seats })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to book ticket');
      setReferenceCode(data.referenceCode);
    } catch (err) {
      setError(err.message);
    }
  };

  if (referenceCode) {
    return (
      <div className="min-h-screen bg-gray-50 font-sans flex items-center justify-center p-6">
        <div className="bg-white border border-gray-200 p-10 max-w-lg w-full text-center rounded-xl shadow-sm">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6 text-green-600">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7"></path></svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Ticket Confirmed</h2>
          <p className="text-gray-500 mb-8">Please save your reference code to view or cancel this ticket.</p>
          
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 mb-8">
            <div className="text-sm font-semibold text-gray-500 mb-1">Reference Code</div>
            <div className="text-4xl font-mono text-gray-900 tracking-wider font-bold">{referenceCode}</div>
          </div>
          
          <div className="flex gap-4">
            <button onClick={() => navigate('/')} className="flex-1 bg-white text-gray-700 font-semibold py-3 rounded-lg border border-gray-300 hover:bg-gray-50 transition-colors">Map</button>
            <button onClick={() => navigate('/my-booking')} className="flex-1 bg-orange-600 text-white font-semibold py-3 rounded-lg hover:bg-orange-700 transition-colors">View Ticket</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col">
      <header className="bg-white border-b border-orange-200 p-4 flex justify-between items-center z-10 px-8 shadow-sm relative jali-pattern">
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="flex items-center gap-3 mt-2 relative z-10">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-48 h-auto object-contain drop-shadow-sm" />
        </div>
        <nav className="flex gap-6 text-sm font-semibold text-gray-600 relative z-10">
          <button onClick={() => navigate('/')} className="hover:text-orange-600 transition-colors">Live Map</button>
          <button onClick={() => navigate('/routes')} className="hover:text-orange-600 transition-colors">Route Info</button>
          <button className="text-orange-600">Tickets</button>
          <button onClick={() => navigate('/my-booking')} className="hover:text-orange-600 transition-colors">My Booking</button>
        </nav>
      </header>

      <div className="flex-1 flex items-center justify-center p-8">
        <div className="bg-white border border-gray-200 rounded-xl p-8 max-w-2xl w-full shadow-sm">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">Issue New Ticket</h2>
          
          {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md mb-6 text-sm font-medium">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="mb-5">
              <label className="block text-sm font-semibold text-gray-700 mb-1.5">Route</label>
              <select 
                className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                value={selectedRouteId}
                onChange={e => { setSelectedRouteId(e.target.value); setBoardingStop(''); setDestinationStop(''); }}
                required
              >
                <option value="">Select a route</option>
                {routes.map(r => <option key={r._id} value={r._id}>{r.name} ({r.startPoint} - {r.endPoint})</option>)}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-5 mb-5">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">Boarding Stop</label>
                <select 
                  className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:bg-gray-100 disabled:text-gray-400"
                  value={boardingStop}
                  onChange={e => { setBoardingStop(e.target.value); setDestinationStop(''); }}
                  disabled={!selectedRouteId}
                  required
                >
                  <option value="">Select boarding</option>
                  {stops.slice(0, -1).map(s => <option key={s._id} value={s.name}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">Destination Stop</label>
                <select 
                  className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:bg-gray-100 disabled:text-gray-400"
                  value={destinationStop}
                  onChange={e => setDestinationStop(e.target.value)}
                  disabled={!boardingStop}
                  required
                >
                  <option value="">Select destination</option>
                  {validDestinationStops.map(s => <option key={s._id} value={s.name}>{s.name}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-5 mb-8 border-t border-gray-100 pt-5">
              <div className="col-span-2">
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">Passenger Name</label>
                <input 
                  type="text" 
                  className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500" 
                  value={passengerName}
                  onChange={e => setPassengerName(e.target.value)}
                  required
                />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">Phone Number</label>
                <input 
                  type="tel" 
                  className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500" 
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  required
                />
              </div>
              <div className="col-span-1">
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">Seats</label>
                <input 
                  type="number" min="1" max="10"
                  className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 text-center focus:outline-none focus:ring-2 focus:ring-orange-500" 
                  value={seats}
                  onChange={e => setSeats(e.target.value)}
                  required
                />
              </div>
            </div>

            <button type="submit" className="w-full bg-orange-600 text-white font-bold py-3.5 rounded-lg hover:bg-orange-700 transition-colors text-lg">
              Confirm Ticket
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
