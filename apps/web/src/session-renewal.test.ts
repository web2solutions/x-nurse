import { describe, expect, it } from 'bun:test';
import SessionRenewal from './session-renewal';
import { api } from './api';

describe('SessionRenewal', () => {
  it('shares one renewal while two callers overlap', async () => {
    let sessions = 0;
    let renews = 0;
    const originalSession = api.session.bind(api);
    const originalRenew = api.renew.bind(api);
    api.session = async () => {
      sessions += 1;
      return { email: 'a@b.c', csrfToken: 'csrf-1' };
    };
    api.renew = async () => {
      renews += 1;
      await Promise.resolve();
      return {
        accessToken: 'token',
        accessExpiresAt: '2026-12-22T12:00:00.000Z',
        email: 'a@b.c',
        csrfToken: 'csrf-2',
      };
    };
    try {
      const [first, second] = await Promise.all([SessionRenewal.run(), SessionRenewal.run()]);
      expect(first.accessToken).toBe('token');
      expect(second.accessToken).toBe('token');
      expect(sessions).toBe(1);
      expect(renews).toBe(1);
    } finally {
      api.session = originalSession;
      api.renew = originalRenew;
    }
  });
});
