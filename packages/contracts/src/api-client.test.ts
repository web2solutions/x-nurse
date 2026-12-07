import { describe, expect, it } from 'vitest';
import ApiClient, { type FetchLike } from './api-client';

function answering(status: number, body: unknown, seen: string[] = []): FetchLike {
  return async (input) => {
    seen.push(input);
    return new Response(JSON.stringify(body), { status });
  };
}

describe('api client', () => {
  it('reads the health answer from the API base url', async () => {
    const seen: string[] = [];
    const body = { status: 'ok', database: 'ok' };
    const client = new ApiClient('http://api.test/', answering(200, body, seen));
    await expect(client.health()).resolves.toEqual(body);
    expect(seen).toEqual(['http://api.test/v1/health']);
  });

  it('returns the degraded answer when the database is unavailable', async () => {
    const body = { status: 'degraded', database: 'unavailable' };
    await expect(new ApiClient('', answering(503, body)).health()).resolves.toEqual(body);
  });

  it('fails on any other error status or a body outside the contract', async () => {
    await expect(new ApiClient('', answering(500, {})).health())
      .rejects.toThrow('HTTP 500');
    await expect(new ApiClient('', answering(200, { status: 'fine' })).health())
      .rejects.toThrow();
  });

  it('calls the customer auth routes and turns refusals into ApiFailure', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const answers: [number, unknown][] = [
      [202, { status: 'confirmation_required' }],
      [200, { status: 'confirmed' }],
      [200, { accessToken: 't', accessExpiresAt: '2026-12-07T10:15:00.000Z', email: 'a@b.c' }],
      [200, { accessToken: 'u', accessExpiresAt: '2026-12-07T10:30:00.000Z', email: 'a@b.c' }],
      [200, { email: 'a@b.c' }],
      [204, null],
      [401, { code: 'invalid_credentials', fields: [] }],
      [500, 'not json shape'],
    ];
    const client = new ApiClient('http://api.test/', async (url, init) => {
      calls.push({ url, init });
      const [status, body] = answers.shift()!;
      return new Response(status === 204 ? null : JSON.stringify(body), { status });
    });
    await client.signUp({ email: 'a@b.c', password: 'long enough password', timeZone: 'UTC' });
    await client.confirm('token');
    await expect(client.signIn({ email: 'a@b.c', password: 'p' })).resolves.toMatchObject({ accessToken: 't' });
    await expect(client.renew()).resolves.toMatchObject({ accessToken: 'u' });
    await expect(client.me('t')).resolves.toEqual({ email: 'a@b.c' });
    await client.signOut();
    await expect(client.signIn({ email: 'a@b.c', password: 'p' })).rejects.toMatchObject({
      name: 'ApiFailure', status: 401, code: 'invalid_credentials', fields: [],
    });
    await expect(client.renew()).rejects.toMatchObject({ status: 500, code: 'unexpected' });
    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/v1/app/auth/sign-up',
      'http://api.test/v1/app/auth/confirm',
      'http://api.test/v1/app/auth/sign-in',
      'http://api.test/v1/app/auth/renew',
      'http://api.test/v1/app/me',
      'http://api.test/v1/app/auth/sign-out',
      'http://api.test/v1/app/auth/sign-in',
      'http://api.test/v1/app/auth/renew',
    ]);
    expect(calls.every((call) => call.init?.credentials === 'include')).toBe(true);
    expect((calls[4]!.init?.headers as Record<string, string>).authorization).toBe('Bearer t');
  });

  it('calls the recovery routes and turns a bad token into ApiFailure (002/FR-004)', async () => {
    const calls: string[] = [];
    const answers: [number, unknown][] = [
      [202, { status: 'recovery_sent' }],
      [200, { status: 'reset' }],
      [400, { code: 'invalid_token', fields: [] }],
    ];
    const client = new ApiClient('http://api.test', async (url) => {
      calls.push(url);
      const [status, body] = answers.shift()!;
      return new Response(JSON.stringify(body), { status });
    });
    await client.forgotPassword({ email: 'a@b.c' });
    await client.resetPassword({ token: 'tok', password: 'a brand new passphrase' });
    await expect(client.resetPassword({ token: 'tok', password: 'a brand new passphrase' }))
      .rejects.toMatchObject({ name: 'ApiFailure', status: 400, code: 'invalid_token' });
    expect(calls).toEqual([
      'http://api.test/v1/app/auth/forgot-password',
      'http://api.test/v1/app/auth/reset-password',
      'http://api.test/v1/app/auth/reset-password',
    ]);
  });

  it('calls the operator routes with the bearer session token (003/FR-002)', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const replies: [number, unknown][] = [
      [200, { status: 'code_required' }],
      [200, {
        status: 'signed_in', token: 't', email: 'root@example.com', roles: ['super admin'],
      }],
      [200, { email: 'root@example.com', roles: ['super admin'] }],
      [204, null],
      [401, { code: 'session_ended', fields: [] }],
    ];
    const client = new ApiClient('http://api.test', async (url, init) => {
      calls.push({ url, init });
      const [status, body] = replies.shift()!;
      return new Response(body === null ? null : JSON.stringify(body), { status });
    });
    await expect(client.adminSignIn({ email: 'root@example.com', password: 'operator long password' }))
      .resolves.toEqual({ status: 'code_required' });
    await expect(client.adminEnroll('ticket', '123456')).resolves.toMatchObject({ token: 't' });
    await expect(client.adminMe('t')).resolves.toEqual({ email: 'root@example.com', roles: ['super admin'] });
    await client.adminSignOut('t');
    await expect(client.adminMe('t')).rejects.toMatchObject({ status: 401, code: 'session_ended' });
    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/v1/admin/auth/sign-in',
      'http://api.test/v1/admin/auth/enroll',
      'http://api.test/v1/admin/me',
      'http://api.test/v1/admin/auth/sign-out',
      'http://api.test/v1/admin/me',
    ]);
    expect((calls[3]!.init!.headers as Record<string, string>).authorization).toBe('Bearer t');
  });
});

describe('trainingPath', () => {
  it('fills camelCase parameters and encodes the value', async () => {
    const { trainingPath, trainingPaths } = await import('./training');
    expect(trainingPath(trainingPaths.memberFeed, { authorId: 'a b/c' }))
      .toBe('/v1/app/training/feed/a%20b%2Fc');
    expect(trainingPath(trainingPaths.memberPost, { id: 'p-1' }))
      .toBe('/v1/app/training/posts/p-1');
  });
});
