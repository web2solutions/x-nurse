import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { authorizeAccess, signAccessToken } from './access-token';

const secret = 'test-only-secret';
const now = new Date('2026-11-29T12:00:00.000Z');
const expiresAt = new Date(now.getTime() + (15 * 60 * 1000));

describe('audience', () => {
  it('rejects an app token on admin and an admin token on the app', () => {
    const appToken = signAccessToken({
      accountId: 'customer-1',
      audience: 'app',
      expiresAt,
      secret,
    });
    const adminToken = signAccessToken({
      accountId: 'operator-1',
      audience: 'admin',
      expiresAt,
      secret,
    });

    expect(authorizeAccess(appToken, 'admin', secret, now)).toEqual({ status: 'rejected' });
    expect(authorizeAccess(adminToken, 'app', secret, now)).toEqual({ status: 'rejected' });
    expect(authorizeAccess(appToken, 'app', secret, now)).toEqual({
      status: 'authorized',
      accountId: 'customer-1',
    });
    expect(authorizeAccess(adminToken, 'admin', secret, now)).toEqual({
      status: 'authorized',
      accountId: 'operator-1',
    });
    expect(() => signAccessToken({
      accountId: 'customer-1',
      audience: 'app',
      expiresAt,
      secret: '',
    })).toThrow('Access token secret is required');
    expect(authorizeAccess('not-a-token', 'app', secret, now)).toEqual({ status: 'rejected' });
    expect(authorizeAccess(appToken, 'app', '', now)).toEqual({ status: 'rejected' });
    const flipped = appToken.endsWith('a')
      ? `${appToken.slice(0, -1)}b`
      : `${appToken.slice(0, -1)}a`;
    expect(authorizeAccess(flipped, 'app', secret, now)).toEqual({ status: 'rejected' });
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({
      sub: 'customer-1',
      aud: 'other',
      exp: Math.floor(expiresAt.getTime() / 1000),
    })).toString('base64url');
    const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
    expect(authorizeAccess(`${header}.${body}.${signature}`, 'app', secret, now)).toEqual({
      status: 'rejected',
    });
  });
});
