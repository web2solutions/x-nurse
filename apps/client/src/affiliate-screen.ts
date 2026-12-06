import { applyCoupon, commissionOnSignup, recordAffiliateClick } from '@x-nurse/domain';
import type { CommissionState } from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export const affiliateScreen = 'affiliate' as const;

export function openAffiliateLink(clicks: readonly string[], code: string): string[] {
  return recordAffiliateClick(clicks, code);
}

export function commissionForSignup(throughLink: boolean): CommissionState | null {
  return commissionOnSignup(throughLink);
}

export function refuseCoupon(locale: Locale): string {
  const result = applyCoupon(locale);
  return result.status === 'rejected' ? result.error.code : 'coupon_refused';
}
