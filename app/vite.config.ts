import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // lo registra src/lib/aggiornamento.ts
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: 'Rete commerciale Artigianquality',
        short_name: 'Artigianquality',
        description: 'CRM della rete commerciale Artigianquality',
        lang: 'it',
        start_url: '/',
        display: 'standalone',
        background_color: '#fdf8e8',
        theme_color: '#832438',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // I dati arrivano sempre da Supabase: in cache solo i file dell'app.
        globPatterns: ['**/*.{js,css,html,svg,webp}', '**/*-latin-wght-*.woff2'],
        navigateFallback: '/index.html',
        runtimeCaching: [],
        // La versione nuova si attiva subito, senza aspettare che si chiudano le schede aperte.
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  test: {
    environment: 'node',
  },
});
