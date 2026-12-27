import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', '');
  const api = process.env.API_ORIGIN || env.API_ORIGIN || 'http://127.0.0.1:8788';
  const googleClientId = process.env.VITE_GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID
    || process.env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_ID
    || process.env.X_COACH_GOOGLE_CLIENT_ID || env.X_COACH_GOOGLE_CLIENT_ID || '';
  const googleGisUrl = process.env.VITE_GOOGLE_GIS_URL || env.VITE_GOOGLE_GIS_URL
    || 'https://accounts.google.com/gsi/client';
  const browserApi = process.env.VITE_API_URL || env.VITE_API_URL
    || (mode === 'production' ? '' : api);
  // 035/FR-010: the address is written in the bundle, so a build without it must stop.
  if (browserApi === '') {
    throw new Error('VITE_API_URL is required in a production build of the customer app.');
  }
  const base = process.env.VITE_BASE || '/';
  const rooted = base.endsWith('/') ? base : `${base}/`;
  return {
    base: rooted,
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(browserApi),
      'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(googleClientId),
      'import.meta.env.VITE_GOOGLE_GIS_URL': JSON.stringify(googleGisUrl),
    },
    build: {
      // 032 live copy pushed the customer entry over Workbox's 2 MiB precache limit.
      rollupOptions: {
        output: {
          manualChunks(id) {
            return id.includes('live-copy') ? 'live-copy' : undefined;
          },
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        // Classic worker: Workbox loads push-sw.js with importScripts, which a
        // module worker refuses (XNU-267).
        devOptions: { enabled: true, type: 'classic' },
        manifest: {
          name: 'X-Coach',
          short_name: 'X-Coach',
          display: 'standalone',
          start_url: rooted,
          scope: rooted,
          background_color: '#0b1220',
          theme_color: '#0b1220',
          icons: [
            { src: `${rooted}icon-192.png`, sizes: '192x192', type: 'image/png' },
            { src: `${rooted}icon-512.png`, sizes: '512x512', type: 'image/png' },
          ],
        },
        workbox: {
          importScripts: ['push-sw.js'],
          navigateFallback: `${rooted}index.html`,
          navigateFallbackDenylist: [/^\/v1\//u],
          runtimeCaching: [],
          globPatterns: ['**/*.{js,css,html,png,webmanifest}'],
        },
      }),
    ],
    server: {
      // Native filesystem events can stall in macOS worktrees under Bun.
      watch: process.versions.bun && process.platform === 'darwin'
        ? { usePolling: true, interval: 100 } : {},
      proxy: { '/v1': { target: api, changeOrigin: false } },
    },
    preview: { proxy: { '/v1': { target: api, changeOrigin: false } } },
  };
});
