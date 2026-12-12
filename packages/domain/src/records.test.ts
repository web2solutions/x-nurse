import { describe, expect, it } from 'bun:test';
import { deleteProgressRecord, nextInjectionSite, saveCompounded } from './records';

describe('household records', () => {
  it('drops one progress record, walks the site sequence, and keeps a compound', () => {
    const left = deleteProgressRecord([
      { id: 'day-1', photos: ['front'] },
      { id: 'day-2', photos: ['side'] },
    ], 'day-1');
    expect(left).toEqual([{ id: 'day-2', photos: ['side'] }]);
    expect(nextInjectionSite([], null)).toBe('');
    expect(nextInjectionSite(['abdomen left', 'abdomen right'], null)).toBe('abdomen left');
    expect(nextInjectionSite(['abdomen left', 'abdomen right'], 'abdomen left')).toBe('abdomen right');
    expect(nextInjectionSite(['abdomen left', 'abdomen right'], 'abdomen right')).toBe('abdomen left');
    expect(saveCompounded({
      groupId: 'group-a',
      name: 'Blend',
      components: [
        { name: 'a', quantity: 2, unit: 'mg' },
        { name: 'b', quantity: 1, unit: 'mg' },
      ],
    }).components).toHaveLength(2);
  });
});
