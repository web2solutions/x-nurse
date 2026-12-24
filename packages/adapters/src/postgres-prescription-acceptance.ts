import type { Sequelize, Transaction } from 'sequelize';
import type { PrescriptionAcceptanceStore, PrescriptionAcceptanceUnit } from '@x-nurse/application';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';
import PrescriptionAcceptanceWrites, { type Row, type RunSql } from './prescription-acceptance-writes';
import SuggestionBodyCodec from './suggestion-body-codec';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** One transaction per acceptance, with the suggestion row locked (025/FR-024, decision 0040). */
export default class PostgresPrescriptionAcceptance implements PrescriptionAcceptanceStore {
  readonly #sequelize: Sequelize;

  readonly #codec: SuggestionBodyCodec;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#codec = new SuggestionBodyCodec(vault);
  }

  async withOpen<T>(
    memberId: string,
    suggestionId: string,
    work: (unit: PrescriptionAcceptanceUnit) => Promise<T>,
  ): Promise<T | null> {
    if (!uuid.test(suggestionId)) return null;
    return withAccount(this.#sequelize, memberId, async (transaction: Transaction) => {
      const run: RunSql = async (sql, replacements = {}) => {
        const [rows] = await this.#sequelize.query(
          sql,
          { replacements: { ...replacements, memberId }, transaction },
        );
        return rows as Row[];
      };
      // First lock of the transaction, held to its end: the acceptances of one member run one
      // after the other, so each sees the draft of the one before (AC-024.3) and the order of
      // the parts cannot make two of them wait on each other (AC-024.4).
      await run("SELECT pg_advisory_xact_lock(hashtext('prescription-acceptance:' || :memberId))");
      const [row] = await run(
        `SELECT ${SuggestionBodyCodec.columns}
           FROM prescription_suggestions
          WHERE id = :suggestionId AND member_account_id = :memberId AND state = 'open'
            FOR UPDATE`,
        { suggestionId },
      );
      return row ? work(new PrescriptionAcceptanceWrites(this.#codec.view(row), run)) : null;
    });
  }
}
