import { describe, expect, it } from 'bun:test';
import { confirmDuplicate, duplicateRefusal, finishItem } from './inventory-life';

describe('inventory life', () => {
  it('archives a finished item and refuses a duplicate that would open a second cycle', () => {
    expect(finishItem({ id: 'vial-1', history: ['reconstituted'] })).toEqual({
      id: 'vial-1',
      state: 'finished',
      active: false,
      history: ['reconstituted'],
    });
    const draft = { sourceId: 'vial-1', name: 'Morning' };
    expect(confirmDuplicate(false, draft)).toEqual({ created: draft, code: null });
    expect(confirmDuplicate(true, draft)).toEqual({
      created: null,
      code: duplicateRefusal,
    });
  });
});
