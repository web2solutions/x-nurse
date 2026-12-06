import { describe, expect, it } from 'vitest';
import {
  callCatalog, callReveal, showsCatalog, showsReveal,
} from './guards';

describe('role guards', () => {
  it('rejects a catalog editor who calls reveal directly', async () => {
    expect(showsReveal('catalog editor')).toBe(false);
    expect(await callReveal('catalog editor')).toEqual({ code: 'role_denied' });
    expect(showsReveal('support')).toBe(true);
    expect(await callReveal('support')).toEqual({ code: null });
    expect(showsCatalog('affiliate finance')).toBe(false);
    expect(await callCatalog('affiliate finance')).toEqual({ code: 'role_denied' });
  });
});
