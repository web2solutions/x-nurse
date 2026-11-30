import { describe, expect, it } from 'vitest';
import { commissionOnSignup, moveCommission, movePayout } from './affiliate';

describe('affiliate', () => {
  it('creates a pending commission on signup and rejects an illegal transition', () => {
    expect(commissionOnSignup(true)).toBe('pending');
    expect(commissionOnSignup(false)).toBeNull();
    expect(moveCommission('pending', 'approved')).toBe('approved');
    expect(movePayout('requested', 'rejected')).toBe('rejected');
    expect(() => moveCommission('paid', 'pending')).toThrow('illegal commission transition');
    expect(() => movePayout('paid', 'requested')).toThrow('illegal payout transition');
  });
});
