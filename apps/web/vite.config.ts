import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', '');
  const api = process.env.API_ORIGIN || env.API_ORIGIN || 'http://127.0.0.1:8788';
  return {
    base: process.env.VITE_BASE || '/',
    plugins: [react(), tailwindcss()],
    server: {
      // Native filesystem events can stall in macOS worktrees under Bun.
      watch: process.versions.bun && process.platform === 'darwin'
        ? { usePolling: true, interval: 100 } : {},
      proxy: { '/v1': { target: api, changeOrigin: false } },
    },
    preview: { proxy: { '/v1': { target: api, changeOrigin: false } } },
  };
});
