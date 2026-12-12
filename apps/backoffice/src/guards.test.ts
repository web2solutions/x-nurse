import { describe, expect, it } from 'bun:test';
import {
  callCatalog, callReveal, showsCatalog, showsReveal,
} from './guards';

describe('role guards', () => {
  it('rejects a catalog editor who calls reveal directly', async () => {
    expect(showsReveal('catalog editor')).toBe(false);
    expect(await callReveal('catalog editor', 'en')).toEqual({ code: 'role_denied' });
    expect(showsReveal('support')).toBe(true);
    expect(await callReveal('support', 'en')).toEqual({ code: null });
    expect(showsCatalog('affiliate finance')).toBe(false);
    expect(await callCatalog('affiliate finance', 'en')).toEqual({ code: 'role_denied' });
  });
});
