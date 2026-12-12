import { defineConfig } from 'vite';

export const serviceWorker = false;

export const outDir = 'dist';

export default defineConfig({
  server: {
    // Native filesystem events can stall in macOS worktrees under Bun.
    watch: process.versions.bun && process.platform === 'darwin'
      ? { usePolling: true, interval: 100 } : {},
  },
  build: {
    outDir,
    emptyOutDir: true,
  },
  plugins: [],
});
