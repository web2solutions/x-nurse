import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';

export type CommissionState = 'pending' | 'approved' | 'rejected' | 'paid';
export type PayoutState = 'requested' | 'approved' | 'rejected' | 'paid';

export type AffiliateSummary = {
  id: string;
  code: string;
  accountEmail: string;
  createdAt: Date;
  clicks: number;
  signUps: number;
  /** Commissions waiting for a decision, in cents. */
  pendingCents: number;
  /** Approved commissions not yet paid, in cents: the balance owed. */
  balanceCents: number;
  /** Payouts paid so far, in cents. */
  paidCents: number;
  openPayouts: number;
};

export type Commission = {
  id: string;
  amountCents: number;
  origin: 'sign_up';
  createdAt: Date;
  state: CommissionState;
  rejectionReason: string | null;
  decidedAt: Date | null;
  decidedByEmail: string | null;
  paidAt: Date | null;
};

export type Payout = {
  id: string;
  amountCents: number;
  requestedAt: Date;
  state: PayoutState;
  rejectionReason: string | null;
  decidedAt: Date | null;
  decidedByEmail: string | null;
  paidAt: Date | null;
  externalReference: string | null;
};

export type AffiliateDetail = AffiliateSummary & { commissions: Commission[]; payouts: Payout[] };

export type CommissionDecision =
  | { action: 'approve' }
  | { action: 'reject'; reason: string }
  | { action: 'pay'; paidAt: Date };

export type PayoutDecision =
  | { action: 'approve' }
  | { action: 'reject'; reason: string }
  | { action: 'pay'; paidAt: Date; externalReference: string };

export type DecisionOutcome = 'decided' | 'not_found' | 'invalid_transition';

export interface AffiliateStore {
  list(): Promise<AffiliateSummary[]>;
  /** The commission per sign-up in cents; 0 means sign-ups create no commission. */
  commissionCents(): Promise<number>;
  setCommissionCents(cents: number, by: string, at: Date): Promise<void>;
  find(id: string): Promise<AffiliateDetail | null>;
  /** Applies the decision under a row lock when `from` is the current state. */
  decideCommission(
    affiliateId: string,
    id: string,
    from: CommissionState,
    to: CommissionState,
    fields: { reason: string | null; paidAt: Date | null; by: string; at: Date },
  ): Promise<DecisionOutcome>;
  decidePayout(
    affiliateId: string,
    id: string,
    from: PayoutState,
    to: PayoutState,
    fields: {
      reason: string | null;
      paidAt: Date | null;
      externalReference: string | null;
      by: string;
      at: Date;
    },
  ): Promise<DecisionOutcome>;
}

export type AffiliateResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'conflict'; code: 'invalid_transition' };

const commissionMoves: Record<CommissionDecision['action'], [CommissionState, CommissionState]> = {
  approve: ['pending', 'approved'],
  reject: ['pending', 'rejected'],
  pay: ['approved', 'paid'],
};

const payoutMoves: Record<PayoutDecision['action'], [PayoutState, PayoutState]> = {
  approve: ['requested', 'approved'],
  reject: ['requested', 'rejected'],
  pay: ['approved', 'paid'],
};

/**
 * Affiliate finance (003/FR-016, FR-017, AC-017.1; decision 0019 item 21). Affiliate finance
 * and the super admin list affiliates with clicks, commissions, and balance, and decide
 * commissions and payouts: a rejection needs a reason, and a paid payout needs the payment
 * date and an external reference. Each call passes the role gate and is audited.
 */
export default class AffiliateDesk {
  readonly #store: AffiliateStore;

  readonly #clock: { now(): Date };

  readonly #gate: OperatorGate;

  constructor(ports: {
    store: AffiliateStore;
    clock: { now(): Date };
    saveAudit: (row: AuditRow) => Promise<void>;
  }) {
    this.#store = ports.store;
    this.#clock = ports.clock;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  async list(
    operator: OperatorContext,
  ): Promise<AffiliateResult<{ affiliates: AffiliateSummary[]; commissionCents: number }>> {
    if (!await this.#allowed(operator, 'affiliates')) {
      return { status: 'denied' };
    }
    const [affiliates, commissionCents] = await Promise.all([
      this.#store.list(), this.#store.commissionCents(),
    ]);
    return { status: 'ok', affiliates, commissionCents };
  }

  /** Sets the commission per sign-up (002/FR-020): 0 to 100000 cents, 0 turns it off. */
  async setCommission(
    operator: OperatorContext,
    cents: number,
  ): Promise<AffiliateResult<{ affiliates: AffiliateSummary[]; commissionCents: number }>> {
    if (!Number.isInteger(cents) || cents < 0 || cents > 100_000) {
      return { status: 'invalid', fields: ['commissionCents'] };
    }
    if (!await this.#allowed(operator, `affiliate-commission:${cents}`)) {
      return { status: 'denied' };
    }
    await this.#store.setCommissionCents(cents, operator.operatorId, this.#clock.now());
    return this.list(operator);
  }

  async detail(
    operator: OperatorContext,
    id: string,
  ): Promise<AffiliateResult<{ affiliate: AffiliateDetail }>> {
    if (!await this.#allowed(operator, `affiliate:${id}`)) {
      return { status: 'denied' };
    }
    const affiliate = await this.#store.find(id);
    return affiliate ? { status: 'ok', affiliate } : { status: 'not_found' };
  }

  async decideCommission(
    operator: OperatorContext,
    affiliateId: string,
    id: string,
    decision: CommissionDecision,
  ): Promise<AffiliateResult<{ affiliate: AffiliateDetail }>> {
    const invalid = AffiliateDesk.#invalid(decision, this.#clock.now());
    if (invalid.length > 0) {
      return { status: 'invalid', fields: invalid };
    }
    if (!await this.#allowed(operator, `commission:${id}:${decision.action}`)) {
      return { status: 'denied' };
    }
    const [from, to] = commissionMoves[decision.action];
    const outcome = await this.#store.decideCommission(affiliateId, id, from, to, {
      reason: decision.action === 'reject' ? decision.reason.trim() : null,
      paidAt: decision.action === 'pay' ? decision.paidAt : null,
      by: operator.operatorId,
      at: this.#clock.now(),
    });
    return this.#after(outcome, affiliateId);
  }

  async decidePayout(
    operator: OperatorContext,
    affiliateId: string,
    id: string,
    decision: PayoutDecision,
  ): Promise<AffiliateResult<{ affiliate: AffiliateDetail }>> {
    const invalid = AffiliateDesk.#invalid(decision, this.#clock.now());
    if (invalid.length > 0) {
      return { status: 'invalid', fields: invalid };
    }
    if (!await this.#allowed(operator, `payout:${id}:${decision.action}`)) {
      return { status: 'denied' };
    }
    const [from, to] = payoutMoves[decision.action];
    const outcome = await this.#store.decidePayout(affiliateId, id, from, to, {
      reason: decision.action === 'reject' ? decision.reason.trim() : null,
      paidAt: decision.action === 'pay' ? decision.paidAt : null,
      externalReference: decision.action === 'pay' ? decision.externalReference.trim() : null,
      by: operator.operatorId,
      at: this.#clock.now(),
    });
    return this.#after(outcome, affiliateId);
  }

  async #after(
    outcome: DecisionOutcome,
    affiliateId: string,
  ): Promise<AffiliateResult<{ affiliate: AffiliateDetail }>> {
    if (outcome === 'not_found') {
      return { status: 'not_found' };
    }
    if (outcome === 'invalid_transition') {
      return { status: 'conflict', code: 'invalid_transition' };
    }
    const affiliate = await this.#store.find(affiliateId);
    return affiliate ? { status: 'ok', affiliate } : { status: 'not_found' };
  }

  /**
   * A rejection needs a reason. A payment needs a calendar day that is not after today, plus a
   * reference for a payout. The API stores the day at noon UTC so the date does not shift in
   * Brazil; comparing that instant with the clock would refuse a payment made in the morning.
   */
  static #invalid(decision: CommissionDecision | PayoutDecision, now: Date): string[] {
    if (decision.action === 'reject') {
      const { length } = decision.reason.trim();
      return length >= 5 && length <= 500 ? [] : ['reason'];
    }
    if (decision.action === 'pay') {
      const fields: string[] = [];
      const paidDay = decision.paidAt.toISOString().slice(0, 10);
      if (Number.isNaN(decision.paidAt.getTime()) || paidDay > now.toISOString().slice(0, 10)) {
        fields.push('paidAt');
      }
      if ('externalReference' in decision) {
        const { length } = decision.externalReference.trim();
        if (length < 3 || length > 120) {
          fields.push('externalReference');
        }
      }
      return fields;
    }
    return [];
  }

  async #allowed(operator: OperatorContext, target: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'affiliates:write',
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
