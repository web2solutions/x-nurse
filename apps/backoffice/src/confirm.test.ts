import { describe, expect, it } from 'bun:test';
import { confirmDialog, confirmTyped } from './confirm';

describe('confirm dialog', () => {
  it('proceeds only when the typed value equals the target', () => {
    expect(confirmDialog).toBe('confirm');
    expect(confirmTyped('owner@example.com', 'owner@example.com')).toBe(true);
    expect(confirmTyped('other@example.com', 'owner@example.com')).toBe(false);
    expect(confirmTyped('', 'owner@example.com')).toBe(false);
  });
});
