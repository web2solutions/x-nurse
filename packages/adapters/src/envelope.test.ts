import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { openHealth, sealHealth } from './envelope';

describe('health envelope', () => {
  it('stores ciphertext that is unreadable without the master key', () => {
    const master = randomBytes(32);
    const sealed = sealHealth({
      healthNotes: 'private note',
      dose: '0.5 mg',
    }, master);

    expect(Object.keys(sealed).sort()).toEqual(['fields', 'wrappedKey']);
    expect(sealed.fields.healthNotes?.includes('private note')).toBe(false);
    expect(sealed.fields.dose?.includes('0.5 mg')).toBe(false);
    expect(JSON.stringify(sealed).includes('private note')).toBe(false);
    expect(openHealth(sealed, master)).toEqual({
      healthNotes: 'private note',
      dose: '0.5 mg',
    });
    expect(() => openHealth(sealed, randomBytes(32))).toThrow();
    expect(() => sealHealth({ note: 'x' }, Buffer.alloc(16))).toThrow('Master key must be 32 bytes');
  });

  it('reuses the wrapped group key', () => {
    const master = randomBytes(32);
    const first = sealHealth({ note: 'first' }, master);
    const second = sealHealth({ note: 'second' }, master, first.wrappedKey);
    expect(second.wrappedKey).toBe(first.wrappedKey);
    expect(openHealth(second, master)).toEqual({ note: 'second' });
  });
});
