import React, { useState, useEffect } from 'react';

/**
 * InstallButton
 * In-app "Install Mysuru Yatra" button.
 * - Appears only when the browser reports it can install (beforeinstallprompt).
 * - Detects iOS Safari (which lacks beforeinstallprompt) and provides a clear guide hint:
 *   (Share -> Add to Home Screen).
 * - Disappears when already running in standalone PWA mode.
 */
export default function InstallButton({
  variant = 'default', // 'default' | 'compact' | 'header' | 'floating'
  className = ''
}) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstallable, setIsInstallable] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSHint, setShowIOSHint] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    // Check if already in standalone display mode
    const standaloneMode = window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true ||
      document.referrer.includes('android-app://');

    setIsStandalone(standaloneMode);
    if (standaloneMode) return;

    // Detect iOS devices
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isAppleDevice = /iphone|ipad|ipod/.test(userAgent) && !window.MSStream;
    const isSafari = isAppleDevice && !/crios|fxios|optios/.test(userAgent);
    setIsIOS(isSafari);

    // Listen for beforeinstallprompt event
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    const handleAppInstalled = () => {
      setIsInstallable(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (isIOS) {
      setShowIOSHint(prev => !prev);
      return;
    }

    if (!deferredPrompt) return;

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstallable(false);
    }
    setDeferredPrompt(null);
  };

  // If already installed in standalone mode, do not render
  if (isStandalone) {
    return null;
  }

  // If not installable and not iOS Safari, do not render
  if (!isInstallable && !isIOS) {
    return null;
  }

  // Header/Compact style for navbars
  if (variant === 'header' || variant === 'compact') {
    return (
      <div className="relative inline-block">
        <button
          onClick={handleInstallClick}
          className={`px-2.5 py-1.5 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer ${className}`}
          title="Install Mysuru Yatra as App"
        >
          <span>📲</span>
          <span>Install<span className="hidden xs:inline"> App</span></span>
        </button>

        {/* iOS Instruction Popover */}
        {showIOSHint && isIOS && (
          <div className="absolute right-0 top-full mt-2 w-72 bg-white text-slate-800 rounded-2xl shadow-2xl p-4 border-2 border-orange-300 z-[9995] text-xs animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2 mb-2 font-bold text-gray-900">
              <span className="flex items-center gap-1.5">
                <span>🍎</span>
                <span>Install on iOS Safari</span>
              </span>
              <button onClick={() => setShowIOSHint(false)} className="text-gray-400 hover:text-gray-600 text-sm p-1">✕</button>
            </div>
            <ol className="list-decimal pl-4 space-y-1.5 text-gray-700 text-[11px] leading-snug">
              <li>Tap the <strong>Share</strong> button <span className="inline-block px-1 bg-gray-100 rounded text-[10px]">⎋</span> at the bottom of Safari.</li>
              <li>Scroll down the actions and tap <strong>"Add to Home Screen"</strong> <span className="inline-block px-1 bg-gray-100 rounded text-[10px]">➕</span>.</li>
              <li>Tap <strong>Add</strong> in the top-right corner to launch full-screen with offline support.</li>
            </ol>
          </div>
        )}
      </div>
    );
  }

  // Floating or full card style
  return (
    <div className={`relative ${className}`}>
      <button
        onClick={handleInstallClick}
        className="w-full py-2.5 px-3.5 bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all cursor-pointer border border-orange-300"
      >
        <span>📲</span>
        <span>Install Mysuru Yatra App</span>
      </button>

      {/* iOS Instruction Popover */}
      {showIOSHint && isIOS && (
        <div className="absolute left-0 right-0 bottom-full mb-2 bg-white text-slate-800 rounded-2xl shadow-2xl p-4 border-2 border-orange-300 z-[9995] text-xs">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2 mb-2 font-bold text-gray-900">
            <span className="flex items-center gap-1.5">
              <span>🍎</span>
              <span>Install on iOS Safari</span>
            </span>
            <button onClick={() => setShowIOSHint(false)} className="text-gray-400 hover:text-gray-600 text-sm p-1">✕</button>
          </div>
          <ol className="list-decimal pl-4 space-y-1.5 text-gray-700 text-[11px] leading-snug">
            <li>Tap the <strong>Share</strong> button <span className="inline-block px-1 bg-gray-100 rounded text-[10px]">⎋</span> at the bottom of Safari.</li>
            <li>Scroll down the actions and tap <strong>"Add to Home Screen"</strong> <span className="inline-block px-1 bg-gray-100 rounded text-[10px]">➕</span>.</li>
            <li>Tap <strong>Add</strong> in the top-right corner to launch full-screen with offline support.</li>
          </ol>
        </div>
      )}
    </div>
  );
}
