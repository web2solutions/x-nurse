import { describe, expect, it } from 'bun:test';
import { undoRejection } from './dose-state';

describe('rejected dose', () => {
  it('returns to pending and deducts nothing', () => {
    expect(undoRejection()).toEqual({ state: 'pending', deducted: 0 });
  });
});
