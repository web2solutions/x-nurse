import { describe, expect, it } from 'bun:test';
import { AssumeWindowCloser, type AssumeDose } from './assume-dose';

const pending: AssumeDose = {
  id: 'dose-1',
  state: 'pending',
  origin: null,
  windowEnded: true,
  quantity: 0.5,
};

describe('assume mode', () => {
  it('marks the dose taken once and undo restores the stock', () => {
    const first = new AssumeWindowCloser(10).close('assume', [pending]);
    const second = new AssumeWindowCloser(first.stock).close('assume', first.doses);
    expect(first.doses[0]).toMatchObject({ state: 'taken', origin: 'automatic' });
    expect(first.stock).toBe(9.5);
    expect(second).toEqual(first);

    const restored = new AssumeWindowCloser(first.stock).undo(first.doses[0] as AssumeDose);
    expect(restored).toEqual({
      dose: { ...pending, state: 'pending' },
      stock: 10,
    });
    expect(new AssumeWindowCloser(10).close('manual', [pending]).stock).toBe(10);
    expect(new AssumeWindowCloser(10).undo(pending)).toEqual({ status: 'rejected' });
  });
});
