// Shared backend API & Socket.IO base URL.
// - If VITE_API_URL is set (e.g. split Vercel frontend + Render backend), use it.
// - In production builds served same-origin by Express, use '' (relative origin).
// - In local development, point to port 5000 on localhost or the LAN IP (for mobile testing).
const envApiUrl = import.meta.env.VITE_API_URL?.trim();

export const API_BASE = envApiUrl
  ? envApiUrl.replace(/\/+$/, '')
  : import.meta.env.PROD
    ? ''
    : typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'http://localhost:5000'
      : typeof window !== 'undefined'
        ? `http://${window.location.hostname}:5000`
        : '';

// Socket.IO accepts undefined to connect to the current page origin (auto wss:// on HTTPS).
export const SOCKET_URL = API_BASE || undefined;
