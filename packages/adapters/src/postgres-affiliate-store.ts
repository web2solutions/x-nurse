import type {
  AffiliateDetail, AffiliateStore, AffiliateSummary, Commission, CommissionState, DecisionOutcome,
  Payout, PayoutState,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type SummaryRow = {
  id: string; code: string; account_email: string; created_at: Date | string;
  clicks: number | string; sign_ups: number | string; pending_cents: number | string;
  balance_cents: number | string; paid_cents: number | string; open_payouts: number | string;
};

type DecisionRow = {
  id: string; amount_cents: number | string; state: string; rejection_reason: string | null;
  decided_at: Date | string | null; decided_by_email: string | null; paid_at: Date | string | null;
};

const date = (value: Date | string | null): Date | null => (
  value === null ? null : new Date(value));

const summaries = `SELECT f.id, f.code, a.email AS account_email, f.created_at,
    (SELECT count(*) FROM affiliate_clicks k WHERE k.affiliate_id = f.id) AS clicks,
    (SELECT count(*) FROM affiliate_commissions c WHERE c.affiliate_id = f.id) AS sign_ups,
    (SELECT coalesce(sum(amount_cents), 0) FROM affiliate_commissions c
      WHERE c.affiliate_id = f.id AND c.state = 'pending') AS pending_cents,
    (SELECT coalesce(sum(amount_cents), 0) FROM affiliate_commissions c
      WHERE c.affiliate_id = f.id AND c.state = 'approved') AS balance_cents,
    (SELECT coalesce(sum(amount_cents), 0) FROM affiliate_payouts p
      WHERE p.affiliate_id = f.id AND p.state = 'paid') AS paid_cents,
    (SELECT count(*) FROM affiliate_payouts p
      WHERE p.affiliate_id = f.id AND p.state IN ('requested', 'approved')) AS open_payouts
  FROM affiliates f JOIN accounts a ON a.id = f.account_id`;

const summary = (row: SummaryRow): AffiliateSummary => ({
  id: row.id,
  code: row.code,
  accountEmail: row.account_email,
  createdAt: new Date(row.created_at),
  clicks: Number(row.clicks),
  signUps: Number(row.sign_ups),
  pendingCents: Number(row.pending_cents),
  balanceCents: Number(row.balance_cents),
  paidCents: Number(row.paid_cents),
  openPayouts: Number(row.open_payouts),
});

const decision = (row: DecisionRow) => ({
  id: row.id,
  amountCents: Number(row.amount_cents),
  rejectionReason: row.rejection_reason,
  decidedAt: date(row.decided_at),
  decidedByEmail: row.decided_by_email,
  paidAt: date(row.paid_at),
});

/** Affiliate finance on Postgres (003/FR-016, FR-017), as app_operator. */
export default class PostgresAffiliateStore implements AffiliateStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  list(): Promise<AffiliateSummary[]> {
    return this.#operator(async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `${summaries} ORDER BY balance_cents DESC, open_payouts DESC, f.code`,
        { transaction },
      );
      return (rows as SummaryRow[]).map(summary);
    });
  }

  find(id: string): Promise<AffiliateDetail | null> {
    return this.#operator(async (transaction) => {
      const [rows] = await this.#sequelize.query(`${summaries} WHERE f.id = :id`, {
        replacements: { id }, transaction,
      });
      const found = (rows as SummaryRow[])[0];
      if (!found) {
        return null;
      }
      const [commissions] = await this.#sequelize.query(
        `SELECT c.id, c.amount_cents, c.origin, c.created_at, c.state, c.rejection_reason,
                c.decided_at, o.email AS decided_by_email, c.paid_at
           FROM affiliate_commissions c LEFT JOIN operators o ON o.id = c.decided_by
          WHERE c.affiliate_id = :id ORDER BY c.created_at DESC`,
        { replacements: { id }, transaction },
      );
      const [payouts] = await this.#sequelize.query(
        `SELECT p.id, p.amount_cents, p.requested_at, p.state, p.rejection_reason, p.decided_at,
                o.email AS decided_by_email, p.paid_at, p.external_reference
           FROM affiliate_payouts p LEFT JOIN operators o ON o.id = p.decided_by
          WHERE p.affiliate_id = :id ORDER BY p.requested_at DESC`,
        { replacements: { id }, transaction },
      );
      return {
        ...summary(found),
        commissions: (commissions as (DecisionRow & { created_at: Date | string })[]).map(
          (row): Commission => ({
            ...decision(row),
            origin: 'sign_up',
            createdAt: new Date(row.created_at),
            state: row.state as CommissionState,
          }),
        ),
        payouts: (payouts as (DecisionRow & {
          requested_at: Date | string; external_reference: string | null;
        })[]).map((row): Payout => ({
          ...decision(row),
          requestedAt: new Date(row.requested_at),
          state: row.state as PayoutState,
          externalReference: row.external_reference,
        })),
      };
    });
  }

  decideCommission(
    affiliateId: string,
    id: string,
    from: CommissionState,
    to: CommissionState,
    fields: { reason: string | null; paidAt: Date | null; by: string; at: Date },
  ): Promise<DecisionOutcome> {
    return this.#decide('affiliate_commissions', affiliateId, id, from, to, '', fields);
  }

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
  ): Promise<DecisionOutcome> {
    return this.#decide(
      'affiliate_payouts',
      affiliateId,
      id,
      from,
      to,
      ', external_reference = coalesce(:externalReference, external_reference)',
      fields,
    );
  }

  #decide(
    table: 'affiliate_commissions' | 'affiliate_payouts',
    affiliateId: string,
    id: string,
    from: string,
    to: string,
    extra: string,
    fields: Record<string, unknown>,
  ): Promise<DecisionOutcome> {
    return this.#operator(async (transaction) => {
      const [current] = await this.#sequelize.query(
        `SELECT state FROM ${table} WHERE id = :id AND affiliate_id = :affiliateId FOR UPDATE`,
        { replacements: { id, affiliateId }, transaction },
      );
      const row = (current as { state: string }[])[0];
      if (!row) {
        return 'not_found';
      }
      if (row.state !== from) {
        return 'invalid_transition';
      }
      await this.#sequelize.query(
        `UPDATE ${table}
            SET state = :to, rejection_reason = coalesce(:reason, rejection_reason),
                paid_at = coalesce(:paidAt, paid_at), decided_at = :at, decided_by = :by${extra}
          WHERE id = :id`,
        {
          replacements: {
            externalReference: null, ...fields, id, to,
          },
          transaction,
        },
      );
      return 'decided';
    });
  }

  commissionCents(): Promise<number> {
    return this.#operator(async (transaction) => {
      const [rows] = await this.#sequelize.query(
        'SELECT affiliate_commission_cents AS cents FROM backoffice_settings WHERE id = 1',
        { transaction },
      );
      return Number((rows as { cents: number }[])[0]?.cents ?? 0);
    });
  }

  async setCommissionCents(cents: number, by: string, at: Date): Promise<void> {
    await this.#operator((transaction) => this.#sequelize.query(
      `UPDATE backoffice_settings
          SET affiliate_commission_cents = :cents, updated_at = :at, updated_by = :by
        WHERE id = 1`,
      { replacements: { cents, by, at }, transaction },
    ));
  }

  async #operator<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      return work(transaction);
    });
  }
}
