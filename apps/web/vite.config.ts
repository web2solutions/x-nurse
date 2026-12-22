import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', '');
  const api = process.env.API_ORIGIN || env.API_ORIGIN || 'http://127.0.0.1:8788';
  const browserApi = process.env.VITE_API_URL || env.VITE_API_URL || (
    mode === 'production' && !process.env.API_ORIGIN && !env.API_ORIGIN
      ? 'https://x-coach-api.vercel.app'
      : api
  );
  const base = process.env.VITE_BASE || '/';
  const rooted = base.endsWith('/') ? base : `${base}/`;
  return {
    base: rooted,
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify(browserApi) },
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
