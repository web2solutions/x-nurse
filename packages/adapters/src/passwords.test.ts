import { describe, expect, it } from 'bun:test';
import { hashPassword, verifyPassword } from './passwords';

const password = 'correct horse battery';

describe('password row', () => {
  it('stores Argon2id, not the plaintext', async () => {
    const row = { passwordHash: await hashPassword(password) };

    expect(row.passwordHash).not.toBe(password);
    expect(row.passwordHash.startsWith('$argon2id$')).toBe(true);
    await expect(verifyPassword(row.passwordHash, password)).resolves.toBe(true);
    await expect(verifyPassword(row.passwordHash, 'wrong horse battery')).resolves.toBe(false);
    await expect(hashPassword('')).rejects.toThrow('Password must not be empty');
  });
});
