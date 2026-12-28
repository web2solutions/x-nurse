import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: '/',
  server: {
    watch: process.versions.bun && process.platform === 'darwin'
      ? { usePolling: true, interval: 100 } : {},
    proxy: {
      '/api': { target: 'http://127.0.0.1:8741', changeOrigin: false },
      '/ws': { target: 'ws://127.0.0.1:8741', ws: true },
    },
  },
});
