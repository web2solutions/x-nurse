import { describe, expect, it } from 'bun:test';
import { confirmCombinedShot, confirmWindow } from './windows';

describe('windows', () => {
  it('confirms a window and one shot of two products', () => {
    const doses = [
      {
        id: '1', product: 'Sema', quantity: 0.5, state: 'pending' as const,
      },
      {
        id: '2', product: 'B12', quantity: 1, state: 'pending' as const,
      },
      {
        id: '3', product: 'Carnitine', quantity: 0.2, state: 'pending' as const,
      },
    ];
    expect(confirmWindow(doses).every((dose) => dose.state === 'taken')).toBe(true);
    const shot = confirmCombinedShot(doses.slice(0, 2), 'thigh left', 'morning');
    expect(shot.entries).toHaveLength(2);
    expect(shot.entries.every((entry) => entry.site === 'thigh left' && entry.note === 'morning'))
      .toBe(true);
    expect(shot.deducted).toBe(1.5);
  });
});
