import type { Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import Container from './container';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

describe('api composition root', () => {
  it('answers /v1/health from the migrated database with security and CORS headers', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const container = new Container(env, () => database);
    await expect(container.verify()).rejects.toThrow('refuses to start');
    const server = container.server().create();
    const base = await listen(server);
    try {
      const allowed = await fetch(`${base}/v1/health`, { headers: { origin: 'http://127.0.0.1:5176' } });
      expect(allowed.status).toBe(200);
      expect(await allowed.json()).toEqual({
        status: 'ok',
        database: 'ok',
        migration: '20261206110000-api-role.cjs',
      });
      expect(allowed.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5176');
      expect(allowed.headers.get('x-content-type-options')).toBe('nosniff');
      expect(allowed.headers.get('cache-control')).toBe('no-store');

      const foreign = await fetch(`${base}/v1/health`, { headers: { origin: 'https://evil.example' } });
      expect(foreign.headers.get('access-control-allow-origin')).toBeNull();

      const preflight = await fetch(`${base}/v1/health`, {
        method: 'OPTIONS',
        headers: { origin: 'http://127.0.0.1:5176' },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('access-control-allow-credentials')).toBe('true');
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  });

  it('reports 503 when the database is gone, and 404, 405, 400, 413 for bad requests', async () => {
    const database = await dryRunDatabase();
    const container = new Container(env, () => database);
    await container.close();
    const server = container.server().create();
    const base = await listen(server);
    try {
      const health = await fetch(`${base}/v1/health`);
      expect(health.status).toBe(503);
      expect(await health.json()).toEqual({
        status: 'degraded',
        database: 'unavailable',
        migration: null,
      });
      expect((await fetch(`${base}/v1/admin/accounts`)).status).toBe(404);
      expect((await fetch(`${base}/v1/health`, { method: 'DELETE' })).status).toBe(405);
      const broken = await fetch(`${base}/v1/health`, { method: 'POST', body: '{nope' });
      expect(broken.status).toBe(400);
      const huge = await fetch(`${base}/v1/health`, {
        method: 'POST',
        body: 'x'.repeat(1024 * 1024 + 1),
      }).catch(() => null);
      expect(huge === null || huge.status === 413).toBe(true);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
    }
  });
});
