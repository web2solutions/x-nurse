import { describe, expect, it } from 'vitest';
import { closeAssumeWindows, undoAssumedDose, type AssumeDose } from './assume-dose';

const pending: AssumeDose = {
  id: 'dose-1',
  state: 'pending',
  origin: null,
  windowEnded: true,
  quantity: 0.5,
};

describe('assume mode', () => {
  it('marks the dose taken once and undo restores the stock', () => {
    const first = closeAssumeWindows('assume', [pending], 10);
    const second = closeAssumeWindows('assume', first.doses, first.stock);
    expect(first.doses[0]).toMatchObject({ state: 'taken', origin: 'automatic' });
    expect(first.stock).toBe(9.5);
    expect(second).toEqual(first);

    const restored = undoAssumedDose(first.doses[0] as AssumeDose, first.stock);
    expect(restored).toEqual({
      dose: { ...pending, state: 'pending' },
      stock: 10,
    });
    expect(closeAssumeWindows('manual', [pending], 10).stock).toBe(10);
    expect(undoAssumedDose(pending, 10)).toEqual({ status: 'rejected' });
  });
});
