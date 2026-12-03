import { defineConfig } from 'vite';

export const serviceWorker = false;

export const outDir = 'dist';

export default defineConfig({
  build: {
    outDir,
    emptyOutDir: true,
  },
  plugins: [],
});
