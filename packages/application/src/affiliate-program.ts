export type AffiliateMovementState = 'pending' | 'requested' | 'approved' | 'rejected' | 'paid';

export type OwnCommission = {
  id: string;
  amountCents: number;
  createdAt: Date;
  state: 'pending' | 'approved' | 'rejected' | 'paid';
  rejectionReason: string | null;
};

export type OwnPayout = {
  id: string;
  amountCents: number;
  requestedAt: Date;
  state: 'requested' | 'approved' | 'rejected' | 'paid';
  rejectionReason: string | null;
  paidAt: Date | null;
};

export type OwnAffiliate = {
  code: string;
  createdAt: Date;
  clicks: number;
  commissions: OwnCommission[];
  payouts: OwnPayout[];
};

export interface AffiliateProgramStore {
  /** The account's affiliate with its movements, or null before activation. */
  own(accountId: string): Promise<OwnAffiliate | null>;
  /** Activates the code; 'taken' when another account has it, 'exists' when this one has one. */
  activate(accountId: string, code: string, id: string, at: Date): Promise<'ok' | 'taken' | 'exists'>;
  /**
   * Under a lock on the affiliate, records a payout request when the amount fits the available
   * balance; answers the outcome without writing otherwise.
   */
  requestPayout(accountId: string, request: {
    id: string; amountCents: number; at: Date;
  }): Promise<'ok' | 'no_affiliate' | 'over_balance'>;
  /** Records a click on a code; false when no affiliate has it. */
  recordClick(code: string, id: string, at: Date): Promise<boolean>;
}

export type ProgramView = {
  code: string;
  createdAt: Date;
  clicks: number;
  signUps: number;
  pendingCents: number;
  availableCents: number;
  paidCents: number;
  commissions: OwnCommission[];
  payouts: OwnPayout[];
};

export type ProgramResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'conflict'; code: string };

const codePattern = /^[a-z0-9]+(-[a-z0-9]+)*$/u;

/**
 * The affiliate's own side (001/FR-037, 002/FR-020, AC-037.1): activate a code, see clicks,
 * commissions and payouts with their states and reasons, and request a payout up to the
 * available balance. Available is what was earned (approved and paid commissions) minus every
 * payout not rejected, so a payout and a paid commission never count twice.
 */
export default class AffiliateProgram {
  readonly #store: AffiliateProgramStore;

  readonly #ids: { next(): string };

  readonly #clock: { now(): Date };

  constructor(ports: {
    store: AffiliateProgramStore; ids: { next(): string }; clock: { now(): Date };
  }) {
    this.#store = ports.store;
    this.#ids = ports.ids;
    this.#clock = ports.clock;
  }

  /** A link's code is valid when it could name an affiliate; the stored rule is the same. */
  static validCode(code: string): boolean {
    return code.length >= 3 && code.length <= 32 && codePattern.test(code);
  }

  async view(accountId: string): Promise<ProgramResult<{ affiliate: ProgramView | null }>> {
    const own = await this.#store.own(accountId);
    return { status: 'ok', affiliate: own === null ? null : AffiliateProgram.#summarize(own) };
  }

  async activate(
    accountId: string,
    rawCode: string,
  ): Promise<ProgramResult<{ affiliate: ProgramView | null }>> {
    const code = rawCode.trim().toLowerCase();
    if (!AffiliateProgram.validCode(code)) {
      return { status: 'invalid', fields: ['code'] };
    }
    const outcome = await this.#store.activate(
      accountId,
      code,
      this.#ids.next(),
      this.#clock.now(),
    );
    if (outcome !== 'ok') {
      return { status: 'conflict', code: outcome === 'taken' ? 'code_taken' : 'already_affiliate' };
    }
    return this.view(accountId);
  }

  async requestPayout(
    accountId: string,
    amountCents: number,
  ): Promise<ProgramResult<{ affiliate: ProgramView | null }>> {
    if (!Number.isInteger(amountCents) || amountCents < 100 || amountCents > 10_000_000) {
      return { status: 'invalid', fields: ['amountCents'] };
    }
    const outcome = await this.#store.requestPayout(accountId, {
      id: this.#ids.next(), amountCents, at: this.#clock.now(),
    });
    if (outcome === 'no_affiliate') {
      return { status: 'not_found' };
    }
    if (outcome === 'over_balance') {
      return { status: 'conflict', code: 'over_balance' };
    }
    return this.view(accountId);
  }

  /** Records a click; an unknown code records nothing and answers the same. */
  async recordClick(code: string): Promise<void> {
    const normalized = code.trim().toLowerCase();
    if (AffiliateProgram.validCode(normalized)) {
      await this.#store.recordClick(normalized, this.#ids.next(), this.#clock.now());
    }
  }

  static #summarize(own: OwnAffiliate): ProgramView {
    const sum = (rows: { amountCents: number }[]) => rows.reduce(
      (total, row) => total + row.amountCents,
      0,
    );
    const earned = sum(own.commissions.filter((row) => row.state === 'approved' || row.state === 'paid'));
    const committed = sum(own.payouts.filter((row) => row.state !== 'rejected'));
    return {
      code: own.code,
      createdAt: own.createdAt,
      clicks: own.clicks,
      signUps: own.commissions.length,
      pendingCents: sum(own.commissions.filter((row) => row.state === 'pending')),
      availableCents: Math.max(0, earned - committed),
      paidCents: sum(own.payouts.filter((row) => row.state === 'paid')),
      commissions: own.commissions,
      payouts: own.payouts,
    };
  }
}
