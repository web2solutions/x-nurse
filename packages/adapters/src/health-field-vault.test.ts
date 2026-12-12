import { describe, expect, it } from 'bun:test';
import HealthFieldVault from './health-field-vault';

const keyA = Buffer.alloc(32, 1);
const keyB = Buffer.alloc(32, 2);

describe('health field vault (002/T-114, XNU-95)', () => {
  it('round-trips a value', () => {
    const vault = new HealthFieldVault({ k1: keyA });
    expect(vault.open(vault.seal('ajustada pelo membro'))).toBe('ajustada pelo membro');
  });

  it('stores the value as v1.<keyId>.<wrapped key>.<sealed> in base64url, never plaintext', () => {
    const vault = new HealthFieldVault({ k1: keyA });
    const stored = vault.seal('ajustada');
    const parts = stored.split('.');
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe('v1');
    expect(parts[1]).toBe('k1');
    expect(stored).not.toContain('ajustada');
  });

  it('seals every value differently', () => {
    const vault = new HealthFieldVault({ k1: keyA });
    expect(vault.seal('ajustada')).not.toBe(vault.seal('ajustada'));
  });

  it('seals with the last listed key and still opens values of earlier keys', () => {
    const before = new HealthFieldVault({ k1: keyA });
    const sealed = before.seal('legado');
    const rotated = new HealthFieldVault({ k1: keyA, k2: keyB });
    expect(rotated.open(sealed)).toBe('legado');
    expect(rotated.seal('novo').split('.')[1]).toBe('k2');
  });

  it('throws on an unknown key id instead of guessing', () => {
    const sealed = new HealthFieldVault({ k1: keyA }).seal('x');
    expect(() => new HealthFieldVault({ k2: keyB }).open(sealed))
      .toThrow('Health field key "k1" is not in the ring.');
  });

  it('throws on a value sealed with a different key', () => {
    const sealed = new HealthFieldVault({ k1: keyA }).seal('x');
    const impostor = new HealthFieldVault({ k1: keyB });
    expect(() => impostor.open(sealed)).toThrow();
  });

  it('throws on tampered bytes', () => {
    const vault = new HealthFieldVault({ k1: keyA });
    const stored = vault.seal('ajustada');
    const parts = stored.split('.');
    const last = parts[3]!;
    const flipped = last[0] === 'A' ? `B${last.slice(1)}` : `A${last.slice(1)}`;
    expect(() => vault.open([...parts.slice(0, 3), flipped].join('.'))).toThrow();
  });

  it('throws on a value without the envelope format', () => {
    const vault = new HealthFieldVault({ k1: keyA });
    expect(() => vault.open('ajustada em claro')).toThrow('unknown format');
  });

  it('rejects an empty ring, invalid key ids, and non-32-byte keys', () => {
    expect(() => new HealthFieldVault({})).toThrow('At least one health field key');
    expect(() => new HealthFieldVault({ 'K?': keyA })).toThrow('invalid');
    expect(() => new HealthFieldVault({ k1: Buffer.alloc(31, 1) })).toThrow('32 bytes');
  });
});
