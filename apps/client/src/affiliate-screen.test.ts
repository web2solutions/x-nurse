import { describe, expect, it } from 'bun:test';
import { commissionForSignup, openAffiliateLink, refuseCoupon } from './affiliate-screen';

describe('affiliate', () => {
  it('creates a pending commission when someone signs up through the link', () => {
    expect(openAffiliateLink([], 'ana')).toEqual(['ana']);
    expect(commissionForSignup(true)).toBe('pending');
    expect(commissionForSignup(false)).toBeNull();
    expect(refuseCoupon('en')).toBe('coupon_refused');
  });
});
