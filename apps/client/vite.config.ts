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
