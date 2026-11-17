import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

export default function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();

  const currentPath = location.pathname;

  const navItems = [
    { path: '/', label: t('nav_map'), icon: '🗺️' },
    { path: '/routes', label: t('nav_routes'), icon: '🛣️' },
    { path: '/book', label: t('nav_book'), icon: '🎟️' },
    { path: '/my-booking', label: t('nav_my_booking'), icon: '🎫' },
    { path: '/validate', label: t('nav_validate'), icon: '⚡' }
  ];

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-orange-200/90 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]"
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 6px)' }}
      aria-label="Mobile Bottom Navigation"
    >
      {/* Royal Mysore Gold Accent Top Bar */}
      <div className="h-0.5 w-full bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400"></div>

      <div className="flex items-center justify-around px-1 pt-1.5 pb-1">
        {navItems.map((item) => {
          const isActive = currentPath === item.path;

          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 min-h-[48px] cursor-pointer select-none ${
                isActive
                  ? 'text-orange-600 font-bold'
                  : 'text-slate-500 hover:text-slate-800 font-medium'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <span className={`text-lg transition-transform duration-150 ${isActive ? 'scale-110' : 'opacity-80'}`}>
                  {item.icon}
                </span>
                {isActive && (
                  <span className="absolute -bottom-1 w-1 h-1 rounded-full bg-orange-600"></span>
                )}
              </div>
              <span className={`text-[10px] mt-0.5 tracking-tight truncate max-w-[64px] ${isActive ? 'font-extrabold text-orange-600' : 'text-slate-500'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

