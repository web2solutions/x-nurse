import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { buildTargets, outDirFor } from '../vite.config';
import { appRoutes, paymentRoutes } from './routes';
import { mount } from './index';

const clientRoot = fileURLToPath(new URL('..', import.meta.url));

describe('client shell', () => {
  it('has no payment route on web, the installable app, or the store bundle', () => {
    expect(paymentRoutes(appRoutes)).toEqual([]);
    expect(buildTargets).toEqual(['web', 'pwa', 'store']);
    expect(outDirFor('store')).toBe('dist/store');
    const root = { innerHTML: '' };
    mount(root, '/checkout');
    expect(root.innerHTML).toContain('data-screen="/sign-in"');
    expect(root.innerHTML.includes('checkout')).toBe(false);
    buildTargets.forEach((target) => {
      execFileSync(process.execPath, ['--bun', 'vite', 'build', '--mode', target], {
        cwd: clientRoot,
        stdio: 'pipe',
      });
    });
    expect(existsSync(path.join(clientRoot, 'dist/web/index.html'))).toBe(true);
    expect(existsSync(path.join(clientRoot, 'dist/pwa/sw.js'))).toBe(true);
    const storeHtml = readFileSync(path.join(clientRoot, 'dist/store/index.html'), 'utf8');
    expect(storeHtml.includes('checkout')).toBe(false);
    const capacitor = JSON.parse(readFileSync(path.join(clientRoot, 'capacitor.config.json'), 'utf8')) as {
      webDir: string;
    };
    expect(capacitor.webDir).toBe('dist/store');
  }, 120000);
});
