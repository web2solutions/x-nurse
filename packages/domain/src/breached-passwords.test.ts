import { describe, expect, it } from 'bun:test';
import BreachedPasswords from './breached-passwords';

// The digest function is a port: the tests inject a fixed table, so the unit test proves
// the binary search without depending on a SHA-1 implementation (002/FR-027, AC-027.1).

const digests: Record<string, string> = {
  123456: '7c4a8d09ca3762af61e59520943dc26494f8941b',
  password: '5baa61e4c9b93f3f0682250b6cf8331b7ee68fd8',
  qwerty: 'b1b3773a05c0ed0176787a4f1574ff0075f7521e',
};

const sorted = Object.values(digests).sort();

const sha1 = (text: string): string => digests[text] ?? `0${text}`;

describe('BreachedPasswords', () => {
  it('refuses a password whose digest is on the list', () => {
    const breached = new BreachedPasswords(sorted, sha1);
    expect(breached.isBreached('123456')).toBe(true);
    expect(breached.isBreached('password')).toBe(true);
    expect(breached.isBreached('qwerty')).toBe(true);
  });

  it('accepts a password whose digest is not on the list', () => {
    const breached = new BreachedPasswords(sorted, sha1);
    expect(breached.isBreached('uma frase longa e segura')).toBe(false);
  });

  it('finds the first and the last entry of the sorted list', () => {
    const [first, last] = [sorted[0]!, sorted[sorted.length - 1]!];
    const byDigest = (digest: string) => (text: string) => (text === 'hit' ? digest : `0${text}`);
    expect(new BreachedPasswords(sorted, byDigest(first)).isBreached('hit')).toBe(true);
    expect(new BreachedPasswords(sorted, byDigest(last)).isBreached('hit')).toBe(true);
  });

  it('accepts everything against an empty list', () => {
    const breached = new BreachedPasswords([], sha1);
    expect(breached.isBreached('123456')).toBe(false);
  });
});
