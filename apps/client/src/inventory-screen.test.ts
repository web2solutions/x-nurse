import { describe, expect, it } from 'bun:test';
import {
  archiveFinished,
  discardFromGrid,
  editRemaining,
  linkableGrid,
  recordReadyItem,
  saveDuplicate,
  reconstituteSealed,
} from './inventory-screen';

describe('inventory', () => {
  it('drops a discarded item from the grid and keeps the history', async () => {
    const result = await discardFromGrid({
      itemId: 'item-1',
      state: 'in use',
      history: ['reconstituted'],
    });
    expect(result.grid).toEqual([]);
    expect(result.history).toEqual(['reconstituted']);
    expect(editRemaining('en')).toEqual({ saved: false, code: 'remaining_is_derived' });
    expect(await reconstituteSealed('item-1', 2, 'en')).toEqual({ state: 'in use', code: null });
    expect(await reconstituteSealed('item-1', 0, 'en')).toEqual({
      state: null,
      code: 'validation_failed',
    });
    expect(linkableGrid([
      {
        id: 'sealed', state: 'sealed', expired: false, remaining: 10,
      },
      {
        id: 'open', state: 'in use', expired: false, remaining: 10,
      },
    ]).map((item) => item.id)).toEqual(['open']);
    expect(archiveFinished({ id: 'vial-1', history: ['used'] }).state).toBe('finished');
    expect(saveDuplicate(true, { sourceId: 'vial-1', name: 'Morning' }).created).toBeNull();
    expect(await recordReadyItem('Bacteriostatic', 'en')).toEqual({
      name: 'Bacteriostatic',
      code: null,
    });
  });
});
