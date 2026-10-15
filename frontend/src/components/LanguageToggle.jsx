import React from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function LanguageToggle({ className = '', compact = false }) {
  const { language, toggleLanguage } = useLanguage();

  if (compact) {
    return (
      <button
        onClick={toggleLanguage}
        title={language === 'en' ? 'ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಿ' : 'Switch to English'}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all duration-200 shadow-xs cursor-pointer ${
          language === 'kn'
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
            : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-750'
        } ${className}`}
      >
        <span className="text-sm">🌐</span>
        <span>{language === 'en' ? 'ಕನ್ನಡ' : 'English'}</span>
      </button>
    );
  }

  return (
    <button
      onClick={toggleLanguage}
      title={language === 'en' ? 'ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಿ' : 'Switch to English'}
      className={`group relative inline-flex items-center p-1 rounded-full bg-slate-900 border border-slate-700/80 hover:border-amber-500/50 transition-all duration-300 cursor-pointer shadow-md ${className}`}
    >
      <div className="flex items-center gap-1 text-xs font-bold">
        <span
          className={`px-2.5 py-1 rounded-full transition-all duration-200 flex items-center gap-1 ${
            language === 'en'
              ? 'bg-amber-500 text-slate-950 shadow-sm font-extrabold'
              : 'text-slate-400 group-hover:text-slate-200'
          }`}
        >
          <span>EN</span>
        </span>
        <span
          className={`px-2.5 py-1 rounded-full transition-all duration-200 flex items-center gap-1 ${
            language === 'kn'
              ? 'bg-amber-500 text-slate-950 shadow-sm font-extrabold'
              : 'text-slate-400 group-hover:text-slate-200'
          }`}
        >
          <span>ಕನ್ನಡ</span>
        </span>
      </div>
    </button>
  );
}
