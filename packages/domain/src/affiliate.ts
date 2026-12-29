import BackendError from './backend-error';

export const commissionStates = ['pending', 'approved', 'rejected', 'paid'] as const;
export const payoutStates = ['requested', 'approved', 'rejected', 'paid'] as const;

export type CommissionState = (typeof commissionStates)[number];
export type PayoutState = (typeof payoutStates)[number];

const commissionNext: Record<CommissionState, readonly CommissionState[]> = {
  pending: ['approved', 'rejected'],
  approved: ['paid'],
  rejected: [],
  paid: [],
};

const payoutNext: Record<PayoutState, readonly PayoutState[]> = {
  requested: ['approved', 'rejected'],
  approved: ['paid'],
  rejected: [],
  paid: [],
};

export function commissionOnSignup(throughLink: boolean): CommissionState | null {
  if (!throughLink) {
    return null;
  }
  return 'pending';
}

export function moveCommission(from: CommissionState, to: CommissionState): CommissionState {
  if (!commissionNext[from].includes(to)) {
    throw new BackendError('internal', 'commission.transition', `illegal commission transition ${from} -> ${to}`);
  }
  return to;
}

export function movePayout(from: PayoutState, to: PayoutState): PayoutState {
  if (!payoutNext[from].includes(to)) {
    throw new BackendError('internal', 'payout.transition', `illegal payout transition ${from} -> ${to}`);
  }
  return to;
}
