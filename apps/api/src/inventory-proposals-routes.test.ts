import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import Container from './container';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

/** A 1×1 PNG (68 bytes): real header, below every in-process quality floor. */
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

// 001/FR-027, AC-027.1, NFR-004 (XNU-198, plan 001 §11, decision 0029): the label-photo
// proposal route — authenticated, proposal-only (nothing saved until the person confirms),
// and fail-closed 503 when no adapter is configured.
describe('item proposal routes (001/FR-027)', () => {
  it('fails closed without an adapter and answers a proposal with one, saving nothing', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const readerCalls: unknown[] = [];
    const fetchImpl = async (url: string, init: RequestInit) => {
      if (url.startsWith('http://reader.test')) {
        readerCalls.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({
          productName: 'Exemplo 10 mg',
          quantityMode: 'mass',
          totalMg: 10,
          concentrationMgPerMl: null,
          volumeMl: null,
          needsReconstitution: true,
          confidence: false,
        }), { status: 200 });
      }
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    };
    const container = new Container({
      ...env,
      LABEL_READER_URL: 'http://reader.test/extract',
      LABEL_READER_KEY: 'reader-test-key',
    }, () => database, fetchImpl);
    const server = container.server().create();
    const base = await listen(server);
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
      return { status: response.status, body: parsed as Record<string, unknown> };
    };
    try {
      await call('POST', '/v1/app/auth/sign-up', undefined, {
        email: 'dono@example.com', password: 'correct horse battery', timeZone: 'UTC',
      });
      const confirmToken = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token: confirmToken });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'dono@example.com', password: 'correct horse battery',
      });
      const token = signed.body.accessToken as string;
      const file = { contentType: 'image/png', dataBase64: tinyPng.toString('base64') };

      // Without a session the route does not run.
      const anonymous = await call('POST', '/v1/app/inventory/proposals', undefined, { file });
      expect(anonymous.status).toBe(401);

      // The proposal answers unsaved with the warnings; the inventory stays empty (NFR-004).
      const proposed = await call('POST', '/v1/app/inventory/proposals', token, { file });
      expect(proposed.status).toBe(200);
      expect(proposed.body).toEqual({
        productName: 'Exemplo 10 mg',
        quantityMode: 'mass',
        totalMg: 10,
        concentrationMgPerMl: null,
        volumeMl: null,
        needsReconstitution: true,
        confidence: false,
        qualityWarning: 'image_too_small',
        saved: false,
      });
      expect(readerCalls).toHaveLength(1);
      const stock = await call('GET', '/v1/app/inventory', token);
      expect(stock.body.items).toEqual([]);

      // Validation refusal; an oversized payload is refused one layer up, at the API server's
      // 1 MB body limit (see container.test.ts), and the use-case floor is unit-tested.
      const asPdf = await call('POST', '/v1/app/inventory/proposals', token, {
        file: { contentType: 'application/pdf', dataBase64: file.dataBase64 },
      });
      expect(asPdf.status).toBe(400);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  });

  it('answers 503 label_reader_unavailable when no adapter is configured', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
      return { status: response.status, body: parsed as Record<string, unknown> };
    };
    try {
      await call('POST', '/v1/app/auth/sign-up', undefined, {
        email: 'dono@example.com', password: 'correct horse battery', timeZone: 'UTC',
      });
      const confirmToken = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token: confirmToken });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'dono@example.com', password: 'correct horse battery',
      });
      const token = signed.body.accessToken as string;
      const answer = await call('POST', '/v1/app/inventory/proposals', token, {
        file: { contentType: 'image/png', dataBase64: tinyPng.toString('base64') },
      });
      expect(answer.status).toBe(503);
      expect(answer.body.code).toBe('label_reader_unavailable');
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  });
});
