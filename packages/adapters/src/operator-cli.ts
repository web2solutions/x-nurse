import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { BackendError, operatorRoles, PasswordPolicy } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import { bundledBreachedPasswords } from './breached-passwords';
import { createSequelize } from './migrate';
import { hashPassword } from './passwords';

export type OperatorEnv = Record<string, string | undefined>;

/**
 * Owner tool `bun run operator:create`: creates one operator as the migration owner. The password
 * comes from OPERATOR_PASSWORD, never from the command line. Super admins and support enroll a
 * second factor at their first sign-in (003/FR-002).
 */
export default class OperatorCli {
  readonly #open: (url: string) => Sequelize;

  readonly #passwords = new PasswordPolicy();

  readonly #breached = bundledBreachedPasswords();

  constructor(open: (url: string) => Sequelize) {
    this.#open = open;
  }

  async create(env: OperatorEnv): Promise<string> {
    const ownerUrl = env.MIGRATION_DATABASE_URL;
    const email = (env.OPERATOR_EMAIL ?? '').trim().toLowerCase();
    const password = env.OPERATOR_PASSWORD ?? '';
    const roles = (env.OPERATOR_ROLES ?? '').split(',').map((role) => role.trim()).filter(Boolean);
    if (!ownerUrl) {
      throw new BackendError('internal', 'config.invalid', 'MIGRATION_DATABASE_URL is required.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
      throw new BackendError('internal', 'config.invalid', 'OPERATOR_EMAIL must be an e-mail address.');
    }
    if (!this.#passwords.accepts(password)) {
      throw new BackendError('internal', 'config.invalid', 'OPERATOR_PASSWORD must have 12 to 128 characters.');
    }
    if (this.#breached.isBreached(password)) {
      throw new BackendError('internal', 'config.invalid', 'OPERATOR_PASSWORD is on the list of breached passwords.');
    }
    const known = operatorRoles as readonly string[];
    if (roles.length === 0 || !roles.every((role) => known.includes(role))) {
      throw new BackendError('internal', 'config.invalid', `OPERATOR_ROLES must list roles among: ${operatorRoles.join(', ')}.`);
    }
    const id = randomUUID();
    const sequelize = this.#open(ownerUrl);
    try {
      await sequelize.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:id, :email, :passwordHash, ARRAY[:roles]::text[])`,
        {
          replacements: {
            id, email, roles, passwordHash: await hashPassword(password),
          },
        },
      );
    } finally {
      await sequelize.close();
    }
    return id;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  const id = await new OperatorCli(createSequelize).create(process.env);
  process.stdout.write(`Operator created: ${id}\n`);
}
