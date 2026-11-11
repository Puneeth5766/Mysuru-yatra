import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'favicon.svg',
        'apple-touch-icon.png',
        'logo.png',
        'Mysuru(1).png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png'
      ],
      manifest: {
        name: 'Mysuru Yatra',
        short_name: 'Mysuru Yatra',
        description: 'Smart transit tracking, nearest stop discovery, and ticketing for Mysuru city commuters',
        theme_color: '#ea580c',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/socket\.io\//],
        importScripts: ['/custom-sw.js'],
        runtimeCaching: [
          // 1. NEVER cache live transit telemetry, Socket.IO, or driver ping streams (Strictly NetworkOnly)
          {
            urlPattern: ({ url }) => {
              const pathname = url.pathname;
              return pathname.startsWith('/socket.io') ||
                     pathname.startsWith('/api/driver') ||
                     pathname.startsWith('/api/auth') ||
                     pathname.startsWith('/api/admin') ||
                     pathname === '/api/public/buses';
            },
            handler: 'NetworkOnly'
          },
          // 2. OpenStreetMap Map Tiles (CacheFirst with bounded 400 entries & 30-day maxAge)
          {
            urlPattern: /^https:\/\/[abc]\.tile\.openstreetmap\.org\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'openstreetmap-tiles',
              expiration: {
                maxEntries: 400,
                maxAgeSeconds: 30 * 24 * 60 * 60 // 30 days
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          // 3. Static Corridor Routes and Stops (StaleWhileRevalidate for offline availability)
          {
            urlPattern: ({ url }) => {
              return url.pathname.startsWith('/api/public/routes') || url.pathname.startsWith('/api/public/stops');
            },
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'transit-routes-stops',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 7 * 24 * 60 * 60 // 7 days
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          // 4. Google Fonts webfont stylesheets and binaries
          {
            urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 365 * 24 * 60 * 60
              }
            }
          }
        ]
      }
    })
  ]
})
