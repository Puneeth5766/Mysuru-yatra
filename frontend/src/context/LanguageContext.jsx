import React, { createContext, useContext, useState, useEffect } from 'react';
import { translations } from '../i18n/translations';

const LanguageContext = createContext();

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    return localStorage.getItem('mysore_yatra_lang') || 'en';
  });

  useEffect(() => {
    localStorage.setItem('mysore_yatra_lang', language);
    document.documentElement.lang = language;
  }, [language]);

  const toggleLanguage = () => {
    setLanguageState(prev => (prev === 'en' ? 'kn' : 'en'));
  };

  const setLanguage = (lang) => {
    if (lang === 'en' || lang === 'kn') {
      setLanguageState(lang);
    }
  };

  /**
   * Translates a dictionary key into current active language
   */
  const t = (key, fallback = '') => {
    const langDict = translations[language] || translations.en;
    if (langDict[key]) return langDict[key];
    return translations.en[key] || fallback || key;
  };

  /**
   * Intelligently resolves stop name according to current language
   */
  const getStopName = (stop) => {
    if (!stop) return '';
    const rawName = typeof stop === 'string' ? stop : (stop.name || '');
    if (language === 'en') return rawName;

    // Check if stop object has explicit nameKannada
    if (typeof stop === 'object' && stop.nameKannada && stop.nameKannada.trim()) {
      return stop.nameKannada.trim();
    }

    // Check in landmark dictionary
    const knDict = translations.kn?.landmarks || {};
    if (knDict[rawName]) {
      return knDict[rawName];
    }

    // Case-insensitive lookup
    const lower = rawName.toLowerCase();
    for (const [enKey, knVal] of Object.entries(knDict)) {
      if (enKey.toLowerCase() === lower || lower.includes(enKey.toLowerCase())) {
        return knVal;
      }
    }

    return rawName;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, toggleLanguage, t, getStopName }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
