import type { IncomingMessage, ServerResponse } from 'node:http';
import { ServerResponse as Response } from 'node:http';
import { Readable } from 'node:stream';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import handler from '../api/[...path]';
import PreviewServer, { requestPath } from './preview-server';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  APP_ENV: 'preview',
  NODE_ENV: 'production',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

const fakeDatabase = {
  query: async () => [[{ unsafe: false }]],
  close: async () => {},
} as unknown as Sequelize;

afterEach(() => {
  PreviewServer.reset();
});

function call(url: string): { request: IncomingMessage; response: ServerResponse } {
  const request = Readable.from([]) as IncomingMessage;
  request.method = 'GET';
  request.url = url;
  request.headers = {};
  request.socket = { remoteAddress: '127.0.0.1' } as IncomingMessage['socket'];
  return { request, response: new Response(request) };
}

describe('preview request path', () => {
  it('keeps a caller path and strips the function prefix', () => {
    expect(requestPath('/v1/health', {})).toBe('/v1/health');
    expect(requestPath('/api/v1/health?x=1', {})).toBe('/v1/health?x=1');
    expect(requestPath('/api', { 'x-forwarded-uri': '/v1/app/today' })).toBe('/v1/app/today');
    expect(requestPath('/api', {
      'x-invoke-path': ['https://x-coach-api.vercel.app/api/v1/health'],
    })).toBe('/v1/health');
    expect(requestPath('/api/index', { 'x-vercel-original-url': 'not a url' })).toBe('/api/index');
    expect(requestPath(undefined, {})).toBe('/');
  });
});

describe('preview server', () => {
  it('does not cache an application that failed to open', async () => {
    let calls = 0;
    const open = () => {
      calls += 1;
      throw new Error('open failed');
    };
    await expect(PreviewServer.application(env, open)).rejects.toThrow('open failed');
    await expect(PreviewServer.application(env, open)).rejects.toThrow('open failed');
    expect(calls).toBe(2);
  });

  it('takes the client address from the header Vercel sets (002/AC-021.2)', async () => {
    const application = await PreviewServer.application(env, () => fakeDatabase);
    expect(application.config.clientAddressHeader).toBe('x-vercel-forwarded-for');
  });

  it('serves through the existing pipeline and reuses the application', async () => {
    await PreviewServer.application(env, () => fakeDatabase);
    const first = call('/api/v1/health');
    await PreviewServer.handle(first.request, first.response, env);
    expect(first.request.url).toBe('/v1/health');
    expect(first.response.statusCode).toBeGreaterThan(0);

    const second = call('/v1/health');
    await PreviewServer.handle(second.request, second.response, env);
    expect(second.response.statusCode).toBe(first.response.statusCode);
    await expect(PreviewServer.application(env, () => {
      throw new Error('must reuse the open application');
    })).resolves.toBeDefined();
  });

  it('the Vercel entry uses the preview server', async () => {
    await PreviewServer.application(env, () => fakeDatabase);
    const pair = call('/api/v1/health');
    await handler(pair.request, pair.response);
    expect(pair.request.url).toBe('/v1/health');
    expect(pair.response.statusCode).toBeGreaterThan(0);
  });
});
