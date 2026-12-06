import { createHash } from 'node:crypto';
import type { AttemptRule, AttemptStore } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

/** Attempt counters on Postgres, as app_auth; keys are stored only as SHA-256 hashes. */
export default class PostgresAttemptStore implements AttemptStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  take(rules: AttemptRule[], since: Date, now: Date): Promise<boolean> {
    return this.#asAuth(async (transaction) => {
      const hashed = PostgresAttemptStore.#hashed(rules);
      // Serialize concurrent requests on the same keys, in a fixed order, so two of them cannot
      // both pass the last free slot. PGlite runs one session, so only Postgres exercises this.
      const ordered = [...hashed].sort((a, b) => a.hash.localeCompare(b.hash));
      await ordered.reduce(async (previous, rule) => {
        await previous;
        await this.#query(
          transaction,
          'SELECT pg_advisory_xact_lock(hashtext(:hash))',
          { hash: rule.hash },
        );
      }, Promise.resolve());
      await this.#query(transaction, 'DELETE FROM auth_attempts WHERE attempted_at <= :since', { since });
      if (await this.#anyReached(transaction, hashed, since)) {
        return false;
      }
      await this.#insert(transaction, hashed.map((rule) => rule.hash), now);
      return true;
    });
  }

  reached(rules: AttemptRule[], since: Date): Promise<boolean> {
    return this.#asAuth((transaction) => this.#anyReached(
      transaction,
      PostgresAttemptStore.#hashed(rules),
      since,
    ));
  }

  async record(keys: string[], now: Date): Promise<void> {
    await this.#asAuth((transaction) => this.#insert(
      transaction,
      keys.map((key) => PostgresAttemptStore.#hash(key)),
      now,
    ));
  }

  async #anyReached(
    transaction: Transaction,
    rules: { hash: string; limit: number }[],
    since: Date,
  ): Promise<boolean> {
    const counts = await Promise.all(rules.map(async (rule) => {
      const rows = await this.#query(
        transaction,
        `SELECT count(*)::int AS used FROM auth_attempts
         WHERE key_hash = :hash AND attempted_at > :since`,
        { hash: rule.hash, since },
      ) as { used: number | string }[];
      return Number(rows[0]?.used ?? 0) >= rule.limit;
    }));
    return counts.includes(true);
  }

  async #insert(transaction: Transaction, hashes: string[], now: Date): Promise<void> {
    await hashes.reduce(async (previous, hash) => {
      await previous;
      await this.#query(
        transaction,
        'INSERT INTO auth_attempts (key_hash, attempted_at) VALUES (:hash, :now)',
        { hash, now },
      );
    }, Promise.resolve());
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  #asAuth<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      return work(transaction);
    });
  }

  static #hashed(rules: AttemptRule[]): { hash: string; limit: number }[] {
    return rules.map((rule) => ({ hash: PostgresAttemptStore.#hash(rule.key), limit: rule.limit }));
  }

  static #hash(key: string): string {
    return createHash('sha256').update(key).digest('hex');
  }
}
