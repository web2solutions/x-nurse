import { applyCoupon, commissionOnSignup, recordAffiliateClick } from '@x-nurse/domain';
import type { CommissionState } from '@x-nurse/domain';

export const affiliateScreen = 'affiliate' as const;

export function openAffiliateLink(clicks: readonly string[], code: string): string[] {
  return recordAffiliateClick(clicks, code);
}

export function commissionForSignup(throughLink: boolean): CommissionState | null {
  return commissionOnSignup(throughLink);
}

export function refuseCoupon(): string {
  const result = applyCoupon();
  return result.status === 'rejected' ? result.error.code : 'coupon_refused';
}
