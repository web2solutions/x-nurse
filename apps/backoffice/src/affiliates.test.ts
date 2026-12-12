import { describe, expect, it } from 'bun:test';
import { rejectPayout, stepCommission } from './affiliates';

describe('affiliates', () => {
  it('moves each legal state and blocks an empty payout rejection', () => {
    expect(stepCommission('pending', 'approved')).toBe('approved');
    expect(stepCommission('approved', 'paid')).toBe('paid');
    expect(stepCommission('pending', 'rejected')).toBe('rejected');
    expect(() => stepCommission('paid', 'approved')).toThrow(/illegal commission transition/u);
    expect(rejectPayout('requested', '')).toEqual({
      state: 'requested',
      code: 'reason_required',
    });
    expect(rejectPayout('requested', 'duplicate')).toEqual({
      state: 'rejected',
      code: null,
    });
  });
});
