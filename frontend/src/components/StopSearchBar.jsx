import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { MYSURU_VERIFIED_STOPS } from '../utils/mysuruTransitData';

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000'
  : `http://${window.location.hostname}:5000`;

export default function StopSearchBar({ onSelectStop, passengerLocation = null, className = '' }) {
  const { language, t, getStopName } = useLanguage();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced search query
  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/public/stops/search?q=${encodeURIComponent(query)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            setResults(data);
            setIsOpen(true);
            return;
          }
        }
      } catch (err) {
        console.warn('Stop search remote fetch warning, using local dataset fallback:', err);
      }

      // Fast local search fallback across verified Mysuru stops
      const localMatches = MYSURU_VERIFIED_STOPS.filter(s => {
        const enMatch = s.name.toLowerCase().includes(q);
        const knMatch = s.nameKannada && s.nameKannada.includes(q);
        return enMatch || knMatch;
      });
      setResults(localMatches);
      setIsOpen(true);
      setLoading(false);
    }, 200);

    return () => clearTimeout(timeout);
  }, [query]);

  const handleSelect = (stop) => {
    setQuery(getStopName(stop));
    setIsOpen(false);
    if (onSelectStop) {
      onSelectStop(stop);
    }
  };

  const handleClear = () => {
    setQuery('');
    setResults([]);
    setIsOpen(false);
  };

  return (
    <div ref={dropdownRef} className={`relative w-full max-w-md ${className}`}>
      <div className="relative flex items-center">
        <span className="absolute left-3 text-orange-500 text-sm pointer-events-none">
          🔍
        </span>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => {
            if (results.length > 0) setIsOpen(true);
          }}
          placeholder={t('search_stops_placeholder')}
          className="w-full bg-white/95 hover:bg-white focus:bg-white border border-gray-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 rounded-xl pl-9 pr-9 py-2.5 text-xs sm:text-sm text-gray-900 placeholder-gray-400 shadow-md focus:outline-hidden backdrop-blur-md transition-all duration-200"
        />
        {query && (
          <button
            onClick={handleClear}
            className="absolute right-3 text-gray-400 hover:text-gray-700 text-xs p-1 cursor-pointer"
            title="Clear"
          >
            ✕
          </button>
        )}
      </div>

      {/* Autocomplete Dropdown */}
      {isOpen && results.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-white/98 border border-gray-200 rounded-xl shadow-2xl backdrop-blur-md max-h-60 sm:max-h-72 overflow-y-auto z-50 divide-y divide-gray-100 animate-in fade-in slide-in-from-top-2 duration-150">
          {results.map((stop) => {
            const displayName = getStopName(stop);
            const secondaryName = language === 'kn' ? stop.name : (stop.nameKannada || '');

            return (
              <div
                key={stop.id || stop._id || stop.name}
                onClick={() => handleSelect(stop)}
                className="p-3 hover:bg-amber-50/60 transition-colors cursor-pointer flex items-center justify-between gap-3 text-left group"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-orange-500 text-xs">🚏</span>
                    <span className="font-bold text-gray-900 text-sm truncate group-hover:text-orange-600 transition-colors">
                      {displayName}
                    </span>
                  </div>
                  {secondaryName && secondaryName !== displayName && (
                    <div className="text-xs text-gray-500 pl-4 truncate">
                      {secondaryName}
                    </div>
                  )}
                  {stop.routes && stop.routes.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5 pl-4">
                      {stop.routes.map((r, i) => (
                        <span
                          key={i}
                          className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-orange-50 text-orange-800 border border-orange-200"
                        >
                          {r.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs text-orange-600 font-semibold group-hover:underline">
                    {t('view_details')} →
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isOpen && query.trim() && !loading && results.length === 0 && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-white/98 border border-gray-200 rounded-xl p-4 text-center text-xs text-gray-500 shadow-xl z-50 backdrop-blur-md">
          {language === 'kn' ? 'ಯಾವುದೇ ನಿಲ್ದಾಣ ಕಂಡುಬಂದಿಲ್ಲ.' : 'No stops found matching your search.'}
        </div>
      )}
    </div>
  );
}
