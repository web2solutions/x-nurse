import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export const buildTargets = ['web', 'pwa', 'store'] as const;

export type BuildTarget = (typeof buildTargets)[number];

export function outDirFor(mode: string): string {
  if (mode === 'web' || mode === 'pwa' || mode === 'store') {
    return `dist/${mode}`;
  }
  return 'dist/web';
}

export default defineConfig(({ mode }) => ({
  build: {
    outDir: outDirFor(mode),
    emptyOutDir: true,
  },
  server: {
    // Native filesystem events can stall in macOS worktrees under Bun.
    watch: process.versions.bun && process.platform === 'darwin'
      ? { usePolling: true, interval: 100 } : {},
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/v1': 'http://127.0.0.1:8788',
    },
  },
  plugins: mode === 'store' ? [] : [
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'x-nurse',
        short_name: 'x-nurse',
        display: 'standalone',
        start_url: '/',
      },
    }),
  ],
}));
