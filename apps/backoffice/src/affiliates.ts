import {
  moveCommission,
  movePayout,
  type CommissionState,
  type PayoutState,
} from '@x-nurse/domain';

export const affiliateDesk = 'affiliates';

export function stepCommission(from: CommissionState, to: CommissionState): CommissionState {
  return moveCommission(from, to);
}

export function rejectPayout(from: PayoutState, reason: string): {
  state: PayoutState;
  code: string | null;
} {
  if (reason.trim().length === 0) {
    return { state: from, code: 'reason_required' };
  }
  return { state: movePayout(from, 'rejected'), code: null };
}
