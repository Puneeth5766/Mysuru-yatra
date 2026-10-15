import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext';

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
    if (!query.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(`http://localhost:5000/api/public/stops/search?q=${encodeURIComponent(query)}`);
        if (res.ok) {
          const data = await res.json();
          setResults(data);
          setIsOpen(true);
        }
      } catch (err) {
        console.error('Stop search error:', err);
      } finally {
        setLoading(false);
      }
    }, 250);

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
        <span className="absolute left-3 text-slate-400 text-sm pointer-events-none">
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
          className="w-full bg-slate-900/90 hover:bg-slate-900 focus:bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl pl-9 pr-9 py-2 text-xs sm:text-sm text-slate-100 placeholder-slate-400 shadow-md focus:outline-hidden backdrop-blur-md transition-all duration-200"
        />
        {query && (
          <button
            onClick={handleClear}
            className="absolute right-3 text-slate-400 hover:text-slate-200 text-xs p-1 cursor-pointer"
            title="Clear"
          >
            ✕
          </button>
        )}
      </div>

      {/* Autocomplete Dropdown */}
      {isOpen && results.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-slate-900/95 border border-slate-700/80 rounded-xl shadow-2xl backdrop-blur-md max-h-72 overflow-y-auto z-50 divide-y divide-slate-800 animate-in fade-in slide-in-from-top-2 duration-150">
          {results.map((stop) => {
            const displayName = getStopName(stop);
            const secondaryName = language === 'kn' ? stop.name : (stop.nameKannada || '');

            return (
              <div
                key={stop.id}
                onClick={() => handleSelect(stop)}
                className="p-3 hover:bg-slate-800/80 transition-colors cursor-pointer flex items-center justify-between gap-3 text-left group"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-amber-400 text-xs">🚏</span>
                    <span className="font-bold text-slate-100 text-sm truncate group-hover:text-amber-300 transition-colors">
                      {displayName}
                    </span>
                  </div>
                  {secondaryName && secondaryName !== displayName && (
                    <div className="text-xs text-slate-400 pl-4 truncate">
                      {secondaryName}
                    </div>
                  )}
                  {stop.routes && stop.routes.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5 pl-4">
                      {stop.routes.map((r, i) => (
                        <span
                          key={i}
                          className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-amber-200/90 border border-slate-700"
                        >
                          {r.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs text-amber-400 font-semibold group-hover:underline">
                    {t('view_details')} →
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isOpen && query.trim() && !loading && results.length === 0 && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-slate-900/95 border border-slate-700 rounded-xl p-4 text-center text-xs text-slate-400 shadow-xl z-50 backdrop-blur-md">
          {language === 'kn' ? 'ಯಾವುದೇ ನಿಲ್ದಾಣ ಕಂಡುಬಂದಿಲ್ಲ.' : 'No stops found matching your search.'}
        </div>
      )}
    </div>
  );
}
