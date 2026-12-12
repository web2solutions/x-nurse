import type {
  AffiliateProgramStore, OwnAffiliate, OwnCommission, OwnPayout,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

type AffiliateRow = {
  id: string; code: string; created_at: Date | string; clicks: number | string;
};
type CommissionRow = {
  id: string; amount_cents: number | string; created_at: Date | string;
  state: OwnCommission['state']; rejection_reason: string | null;
};
type PayoutRow = {
  id: string; amount_cents: number | string; requested_at: Date | string;
  state: OwnPayout['state']; rejection_reason: string | null; paid_at: Date | string | null;
};

/**
 * The affiliate's own rows on Postgres (001/FR-037, 002/FR-020). The account side runs as
 * app_customer with the account scope, so row-level security limits every read and write to the
 * account's own affiliate; a click runs as app_public, which sees only id and code.
 */
export default class PostgresAffiliateProgramStore implements AffiliateProgramStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  own(accountId: string): Promise<OwnAffiliate | null> {
    return withAccount(
      this.#sequelize,
      accountId,
      (transaction) => this.#own(transaction, accountId),
    );
  }

  activate(
    accountId: string,
    code: string,
    id: string,
    at: Date,
  ): Promise<'ok' | 'taken' | 'exists'> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      if (await this.#own(transaction, accountId)) {
        return 'exists';
      }
      // ON CONFLICT on the code: the other account's row stays invisible, the insert is skipped.
      const [, inserted] = await this.#sequelize.query(
        `INSERT INTO affiliates (id, account_id, code, created_at)
         VALUES (:id, :accountId, :code, :at) ON CONFLICT DO NOTHING`,
        {
          replacements: {
            id, accountId, code, at,
          },
          transaction,
        },
      );
      return Number(inserted ?? 0) > 0 || await this.#own(transaction, accountId) ? 'ok' : 'taken';
    });
  }

  requestPayout(accountId: string, request: {
    id: string; amountCents: number; at: Date;
  }): Promise<'ok' | 'no_affiliate' | 'over_balance'> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [found] = await this.#sequelize.query(
        'SELECT id FROM affiliates WHERE account_id = :accountId',
        { replacements: { accountId }, transaction },
      );
      const affiliateId = (found as { id: string }[])[0]?.id;
      if (!affiliateId) {
        return 'no_affiliate';
      }
      // Two requests at once must not both fit the same balance.
      await this.#sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:affiliateId))', {
        replacements: { affiliateId }, transaction,
      });
      const [balance] = await this.#sequelize.query(
        `SELECT
           (SELECT coalesce(sum(amount_cents), 0) FROM affiliate_commissions
             WHERE affiliate_id = :affiliateId AND state IN ('approved', 'paid'))
           - (SELECT coalesce(sum(amount_cents), 0) FROM affiliate_payouts
             WHERE affiliate_id = :affiliateId AND state <> 'rejected') AS available`,
        { replacements: { affiliateId }, transaction },
      );
      const available = Number((balance as { available: number | string }[])[0]?.available ?? 0);
      if (request.amountCents > available) {
        return 'over_balance';
      }
      await this.#sequelize.query(
        `INSERT INTO affiliate_payouts (id, affiliate_id, amount_cents, requested_at, state)
         VALUES (:id, :affiliateId, :amountCents, :at, 'requested')`,
        { replacements: { ...request, affiliateId }, transaction },
      );
      return 'ok';
    });
  }

  recordClick(code: string, id: string, at: Date): Promise<boolean> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      const [, inserted] = await this.#sequelize.query(
        `INSERT INTO affiliate_clicks (id, affiliate_id, clicked_at)
         SELECT :id, id, :at FROM affiliates WHERE code = :code`,
        { replacements: { id, code, at }, transaction },
      );
      return Number(inserted ?? 0) > 0;
    });
  }

  async #own(transaction: Transaction, accountId: string): Promise<OwnAffiliate | null> {
    const [affiliates] = await this.#sequelize.query(
      `SELECT a.id, a.code, a.created_at,
              (SELECT count(*)::int FROM affiliate_clicks k WHERE k.affiliate_id = a.id) AS clicks
         FROM affiliates a WHERE a.account_id = :accountId`,
      { replacements: { accountId }, transaction },
    );
    const affiliate = (affiliates as AffiliateRow[])[0];
    if (!affiliate) {
      return null;
    }
    const [commissions] = await this.#sequelize.query(
      `SELECT id, amount_cents, created_at, state, rejection_reason FROM affiliate_commissions
        WHERE affiliate_id = :id ORDER BY created_at DESC, id`,
      { replacements: { id: affiliate.id }, transaction },
    );
    const [payouts] = await this.#sequelize.query(
      `SELECT id, amount_cents, requested_at, state, rejection_reason, paid_at FROM affiliate_payouts
        WHERE affiliate_id = :id ORDER BY requested_at DESC, id`,
      { replacements: { id: affiliate.id }, transaction },
    );
    return {
      code: affiliate.code,
      createdAt: new Date(affiliate.created_at),
      clicks: Number(affiliate.clicks),
      commissions: (commissions as CommissionRow[]).map((row) => ({
        id: row.id,
        amountCents: Number(row.amount_cents),
        createdAt: new Date(row.created_at),
        state: row.state,
        rejectionReason: row.rejection_reason,
      })),
      payouts: (payouts as PayoutRow[]).map((row) => ({
        id: row.id,
        amountCents: Number(row.amount_cents),
        requestedAt: new Date(row.requested_at),
        state: row.state,
        rejectionReason: row.rejection_reason,
        paidAt: row.paid_at === null ? null : new Date(row.paid_at),
      })),
    };
  }
}
