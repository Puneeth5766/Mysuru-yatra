import React from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function LanguageToggle({ className = '', compact = false }) {
  const { language, toggleLanguage } = useLanguage();

  if (compact) {
    return (
      <button
        onClick={toggleLanguage}
        title={language === 'en' ? 'ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಿ' : 'Switch to English'}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all duration-200 shadow-2xs cursor-pointer ${
          language === 'kn'
            ? 'bg-orange-100 text-orange-900 border-orange-300 hover:bg-orange-200'
            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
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
      className={`group relative inline-flex items-center p-1 rounded-full bg-white border border-orange-200 hover:border-orange-400 transition-all duration-300 cursor-pointer shadow-xs ${className}`}
    >
      <div className="flex items-center gap-1 text-xs font-bold">
        <span
          className={`px-2.5 py-1 rounded-full transition-all duration-200 flex items-center gap-1 ${
            language === 'en'
              ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-xs font-extrabold'
              : 'text-gray-500 group-hover:text-gray-800'
          }`}
        >
          <span>EN</span>
        </span>
        <span
          className={`px-2.5 py-1 rounded-full transition-all duration-200 flex items-center gap-1 ${
            language === 'kn'
              ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-xs font-extrabold'
              : 'text-gray-500 group-hover:text-gray-800'
          }`}
        >
          <span>ಕನ್ನಡ</span>
        </span>
      </div>
    </button>
  );
}
