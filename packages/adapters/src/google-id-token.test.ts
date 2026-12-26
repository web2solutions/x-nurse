import { describe, expect, it } from 'bun:test';
import HttpGoogleIdTokenVerifier, { verifyGoogleIdToken } from './google-id-token';

describe('Google ID token (001/FR-001, decision 0038)', () => {
  it('002/T-138 reads issue time in seconds only from verified tokeninfo', async () => {
    const read = (iat: unknown) => verifyGoogleIdToken('token', 'client', async () => ({
      ok: true,
      json: async () => ({
        aud: 'client', sub: 'account', email: 'a@example.com', email_verified: 'true', iat,
      }),
    }));
    await Promise.all([1234567890, '1234567890'].map(async (time) => {
      await expect(read(time)).resolves.toMatchObject({ issuedAtSeconds: 1234567890 });
    }));
    const invalid = ['1e9', ' 1234567890', '1.25', 1.25, null, true, {}, -1, '9007199254740993'];
    await Promise.all(invalid.map(async (value) => {
      expect((await read(value))?.issuedAtSeconds).toBeUndefined();
    }));
  });

  it('refuses a payload that is not tokeninfo, an empty token, and a fetch failure', async () => {
    await expect(verifyGoogleIdToken(
      'token',
      'client',
      async () => ({ ok: true, json: async () => 'nope' }),
    )).resolves.toBeNull();
    await expect(verifyGoogleIdToken(
      'token',
      'client',
      async () => ({ ok: false, json: async () => ({}) }),
    )).resolves.toBeNull();
    await expect(verifyGoogleIdToken(
      'token',
      'client',
      async () => ({
        ok: true,
        json: async () => ({
          aud: 'client', sub: 'sub-1', email: 'a@example.com', email_verified: 'true',
        }),
      }),
    )).resolves.toEqual({ subject: 'sub-1', email: 'a@example.com' });
    await expect(verifyGoogleIdToken(
      'token',
      'client',
      async () => ({
        ok: true,
        json: async () => ({
          aud: 'other', sub: 'sub-1', email: 'a@example.com', email_verified: 'true',
        }),
      }),
    )).resolves.toBeNull();
    await expect(verifyGoogleIdToken(
      'token',
      'client',
      async () => ({
        ok: true,
        json: async () => ({
          aud: 'client', sub: 'sub-1', email: 'a@example.com', email_verified: 'false',
        }),
      }),
    )).resolves.toBeNull();
    await expect(verifyGoogleIdToken(
      'token',
      'client',
      async () => ({
        ok: true,
        json: async () => ({ aud: 'client', email: 'a@example.com', email_verified: 'true' }),
      }),
    )).resolves.toBeNull();
    await expect(verifyGoogleIdToken(
      'token',
      'client',
      async () => ({
        ok: true,
        json: async () => ({
          aud: 'client', sub: 1, email: 'a@example.com', email_verified: 'true',
        }),
      }),
    )).resolves.toBeNull();

    const verifier = new HttpGoogleIdTokenVerifier(
      'client',
      'http://google.test/tokeninfo',
      (async () => {
        throw new Error('network');
      }) as unknown as typeof fetch,
    );
    await expect(verifier.verify('')).resolves.toBeNull();
    await expect(verifier.verify('x'.repeat(4097))).resolves.toBeNull();
    await expect(verifier.verify('good')).resolves.toBeNull();
  });
});
