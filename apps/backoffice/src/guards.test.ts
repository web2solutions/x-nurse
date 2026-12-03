import { describe, expect, it } from 'vitest';
import { callReveal, showsReveal } from './guards';

describe('role guards', () => {
  it('rejects a catalog editor who calls reveal directly', async () => {
    expect(showsReveal('catalog editor')).toBe(false);
    expect(await callReveal('catalog editor', 'en')).toEqual({ code: 'role_denied' });
    expect(showsReveal('support')).toBe(true);
    expect(await callReveal('support', 'en')).toEqual({ code: null });
  });
});
