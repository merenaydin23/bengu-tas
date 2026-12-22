/**
 * ============================================================================
 * Bengü Taş — Vite & PWA (Progresif Web Uygulaması) Derleme Konfigürasyonu
 * ----------------------------------------------------------------------------
 * Görevi: React + TypeScript uygulamasını derler, GitHub Pages alt yolu (/bengu-tas/)
 * ayarlarını yönetir ve 14,42 MB ONNX modeli ile WASM motorunu telefon tarayıcısında
 * çevrimdışı hızlı açılış için CacheFirst stratejisiyle önbelleğe alır.
 * ============================================================================
 */

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icons/*.png', 'icons/*.svg', 'fonts/*'],
      manifest: {
        name: 'Bengü Taş — Göktürkçe Çevirmen',
        short_name: 'Bengü Taş',
        description: 'Elinle yaz, atalarının yazısıyla oku — el yazısını Göktürk alfabesine çeviren web uygulaması.',
        theme_color: '#0E1B2B',
        background_color: '#0E1B2B',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Yalnızca hafif uygulama kabuğunu önbelleğe al; büyük ONNX/WASM/Tesseract
        // dosyalarını ilk açılışta 150+ MB indirmemek için runtimeCaching ile isteğe bağlı önbellekle.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,json}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\.(?:onnx|wasm|mjs|traineddata|gz)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bengutas-ml-runtime-v1',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ],
  server: {
    port: 3000,
    open: false
  }
})
