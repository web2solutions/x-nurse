import { describe, expect, it } from 'vitest';
import {
  discardFromGrid,
  editRemaining,
  recordReadyItem,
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
    expect(await recordReadyItem('Bacteriostatic', 'en')).toEqual({
      name: 'Bacteriostatic',
      code: null,
    });
  });
});
