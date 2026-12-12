import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite';

import { attachEntityRoute } from './src/catalog-http';
import { entitySchemaDirectory } from './src/read-schemas';

function mount(server: ViteDevServer | PreviewServer): void {
  attachEntityRoute(server.middlewares.use.bind(server.middlewares), entitySchemaDirectory());
}

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5175,
    // Native filesystem events can stall in macOS worktrees under Bun.
    watch: process.versions.bun && process.platform === 'darwin'
      ? { usePolling: true, interval: 100 } : {},
  },
  preview: { host: '127.0.0.1', port: 5175 },
  build: { outDir: 'dist', emptyOutDir: true },
  plugins: [{
    name: 'entity-schemas',
    configureServer: mount,
    configurePreviewServer: mount,
  }],
});
