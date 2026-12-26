import type { AccountLanguageStore, AccountLocale } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

/** Account language on Postgres, read and written only as app_auth (032/FR-002). */
export default class PostgresAccountLanguageStore implements AccountLanguageStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async readLanguage(accountId: string): Promise<string | null> {
    const rows = await this.#asAuth(async (transaction) => {
      const [found] = await this.#sequelize.query(
        'SELECT language FROM accounts WHERE id = :accountId',
        { replacements: { accountId }, transaction },
      );
      return found as { language: string }[];
    });
    return rows[0]?.language ?? null;
  }

  async writeLanguage(accountId: string, language: AccountLocale): Promise<boolean> {
    const rows = await this.#asAuth(async (transaction) => {
      const [found] = await this.#sequelize.query(
        `UPDATE accounts SET language = :language
         WHERE id = :accountId
         RETURNING id`,
        { replacements: { accountId, language }, transaction },
      );
      return found as { id: string }[];
    });
    return rows.length > 0;
  }

  #asAuth<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      return work(transaction);
    });
  }
}
