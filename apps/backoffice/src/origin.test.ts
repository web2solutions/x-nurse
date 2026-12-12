import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { outDir, serviceWorker } from '../vite.config';
import {
  adminCookie,
  adminOrigin,
  allowsAddress,
  customerAtAdminGate,
  customerCookie,
  customerOrigin,
  vpnRequired,
} from './origin';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('backoffice origin', () => {
  it('denies a customer session and stays off the customer domain', () => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    expect(customerAtAdminGate(now).status).toBe('rejected');
    expect(adminCookie.name).not.toBe(customerCookie.name);
    expect(adminCookie.domain).not.toBe(customerCookie.domain);
    expect(adminOrigin).not.toBe(customerOrigin);
    expect(vpnRequired).toBe(false);
    expect(allowsAddress('203.0.113.5')).toBe(true);
    expect(serviceWorker).toBe(false);
    const source = readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(source).toContain('content="noindex, nofollow"');
    execFileSync(process.execPath, ['--bun', 'vite', 'build'], { cwd: root, stdio: 'pipe' });
    const built = readFileSync(path.join(root, outDir, 'index.html'), 'utf8');
    expect(built).toContain('content="noindex, nofollow"');
    expect(existsSync(path.join(root, outDir, 'sw.js'))).toBe(false);
  }, 120000);
});
