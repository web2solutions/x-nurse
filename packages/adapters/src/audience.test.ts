import { describe, expect, it } from 'vitest';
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
  });
});
