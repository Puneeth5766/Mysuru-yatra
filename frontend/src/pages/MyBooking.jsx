import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function MyBooking() {
  const [referenceCode, setReferenceCode] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [cancelMessage, setCancelMessage] = useState('');
  const navigate = useNavigate();

  const handleLookup = async (e) => {
    e.preventDefault();
    setError('');
    setCancelMessage('');
    setBooking(null);

    try {
      const res = await fetch(`http://localhost:5000/api/bookings/public/lookup?referenceCode=${referenceCode.toUpperCase()}&phoneNumber=${phoneNumber}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to find booking');
      setBooking(data);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('Cancel this ticket?')) return;
    try {
      const res = await fetch('http://localhost:5000/api/bookings/public/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referenceCode: booking.referenceCode, phoneNumber: booking.phoneNumber })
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
    <div className="min-h-screen bg-gray-50 font-sans flex flex-col">
      <header className="bg-white border-b border-orange-200 p-4 flex justify-between items-center px-8 shadow-sm relative jali-pattern">
        <div className="absolute top-0 left-0 right-0 h-1 bg-mysore-gold"></div>
        <div className="flex items-center gap-3 mt-2 relative z-10">
          <img src="/Mysuru(1).png" alt="Mysore Yatra Logo" className="w-48 h-auto object-contain drop-shadow-sm" />
        </div>
        <nav className="flex gap-6 text-sm font-semibold text-gray-600 relative z-10">
          <button onClick={() => navigate('/')} className="hover:text-orange-600 transition-colors">Live Map</button>
          <button onClick={() => navigate('/routes')} className="hover:text-orange-600 transition-colors">Route Info</button>
          <button onClick={() => navigate('/book')} className="hover:text-orange-600 transition-colors">Tickets</button>
          <button className="text-orange-600">My Booking</button>
        </nav>
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="bg-white border border-gray-200 p-8 rounded-xl max-w-md w-full shadow-sm">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">Lookup Ticket</h2>
          
          {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md mb-5 text-sm font-medium">{error}</div>}
          {cancelMessage && <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-md mb-5 text-sm font-medium">{cancelMessage}</div>}

          {!booking ? (
            <form onSubmit={handleLookup}>
              <div className="mb-5">
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">Reference Code</label>
                <input 
                  type="text" 
                  className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-orange-500" 
                  placeholder="e.g. A1B2C3"
                  value={referenceCode}
                  onChange={e => setReferenceCode(e.target.value)}
                  required
                />
              </div>
              <div className="mb-6">
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">Phone Number</label>
                <input 
                  type="tel" 
                  className="w-full bg-white border border-gray-300 rounded-md p-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500" 
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="w-full bg-orange-600 text-white font-bold py-3.5 rounded-lg hover:bg-orange-700 transition-colors text-lg">
                Find Ticket
              </button>
            </form>
          ) : (
            <div>
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-5 mb-6">
                <div className="flex justify-between items-start mb-5">
                  <div>
                    <div className="text-xs font-semibold text-gray-500 mb-1">Code</div>
                    <div className="text-2xl font-mono text-gray-900 font-bold">{booking.referenceCode}</div>
                  </div>
                  <div>
                    <span className={`px-2.5 py-1 text-xs font-bold rounded-md border ${booking.status === 'booked' ? 'border-green-200 text-green-700 bg-green-50' : 'border-red-200 text-red-700 bg-red-50'}`}>
                      {booking.status.toUpperCase()}
                    </span>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4 mb-5 text-sm">
                  <div>
                    <div className="text-xs font-semibold text-gray-500 mb-1">Passenger</div>
                    <div className="font-semibold text-gray-900">{booking.passengerName}</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-gray-500 mb-1">Seats</div>
                    <div className="font-semibold text-gray-900">{booking.seats}</div>
                  </div>
                </div>

                <div className="border-t border-gray-200 pt-4 text-sm">
                  <div className="text-xs font-semibold text-gray-500 mb-1.5">Route</div>
                  <div className="font-bold text-gray-900 mb-3">{booking.route?.name}</div>
                  <div className="flex flex-col gap-1.5 font-medium text-gray-700">
                    <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full border-2 border-gray-400"></div>{booking.boardingStop}</div>
                    <div className="border-l-2 border-gray-200 ml-1 h-3"></div>
                    <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-gray-400"></div>{booking.destinationStop}</div>
                  </div>
                </div>
              </div>

              <div className="flex gap-4">
                <button onClick={() => { setBooking(null); setReferenceCode(''); setPhoneNumber(''); }} className="flex-1 bg-white border border-gray-300 text-gray-700 font-semibold py-3 rounded-lg hover:bg-gray-50 transition-colors">Back</button>
                {booking.status === 'booked' && (
                  <button onClick={handleCancel} className="flex-1 bg-red-600 text-white font-semibold py-3 rounded-lg hover:bg-red-700 transition-colors">Cancel Ticket</button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
