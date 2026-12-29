import {
  createHash, createHmac, pbkdf2Sync, randomBytes,
} from 'node:crypto';
import type { Sequelize } from 'sequelize';
import { BackendError } from '@x-nurse/domain';

const rolePattern = /^[a-z_][a-z0-9_]{0,62}$/u;
const tenantPattern = /^[a-z0-9]+$/u;

const scramIterations = 4096;

/** The API role is the URL user, or the part before a pooler tenant suffix (019/FR-008). */
function apiRoleFromDatabaseUser(user: string): string {
  const separator = user.indexOf('.');
  if (separator === -1) {
    return user;
  }
  const role = user.slice(0, separator);
  const tenant = user.slice(separator + 1);
  if (!tenantPattern.test(tenant)) {
    throw new BackendError('internal', 'database.login', 'DATABASE_URL must name a lower-case role for the API.');
  }
  return role;
}

/** The database login of the API, taken from DATABASE_URL and kept least-privileged. */
export default class ApiLogin {
  readonly user: string;

  readonly #password: string;

  readonly #pooled: boolean;

  constructor(databaseUrl: string) {
    const url = new URL(databaseUrl);
    const login = decodeURIComponent(url.username);
    const user = apiRoleFromDatabaseUser(login);
    const password = decodeURIComponent(url.password);
    if (!rolePattern.test(user)) {
      throw new BackendError('internal', 'database.login', 'DATABASE_URL must name a lower-case role for the API.');
    }
    if (password.length < 12) {
      throw new BackendError('internal', 'database.login', 'DATABASE_URL must carry a password of at least 12 characters.');
    }
    this.user = user;
    this.#pooled = login !== user;
    this.#password = password;
  }

  /**
   * Creates or updates the login as a member of app_api, never superuser, never BYPASSRLS.
   * Runs as the migration owner, which must be a different role.
   */
  async ensure(owner: Sequelize): Promise<void> {
    const [rows] = await owner.query(
      'SELECT current_user AS owner, EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :user) AS found',
      { replacements: { user: this.user } },
    );
    const state = (rows as { owner: string; found: boolean }[])[0];
    if (state?.owner === this.user) {
      throw new BackendError('internal', 'database.login', 'DATABASE_URL must use another role than MIGRATION_DATABASE_URL.');
    }
    // 019/T-008. Avoid changing a verifier just before the pooler reconnects.
    // A mistaken URL must never reactivate or authorize an unrelated role.
    if (state?.found && this.#pooled) {
      const [roles] = await owner.query(
        `SELECT rolcanlogin AND rolinherit AND NOT rolsuper AND NOT rolbypassrls
                AND pg_has_role(oid, 'app_api', 'USAGE') AS ready
           FROM pg_roles WHERE rolname = :user`,
        { replacements: { user: this.user } },
      );
      if ((roles as { ready: boolean }[])[0]?.ready !== true) {
        throw new BackendError('internal', 'database.login', 'DATABASE_URL must name a provisioned, least-privileged API login.');
      }
      return;
    }
    const verb = state?.found ? 'ALTER' : 'CREATE';
    const [ownerRows] = await owner.query(
      'SELECT rolsuper FROM pg_roles WHERE rolname = current_user',
    );
    const ownerIsSuper = (ownerRows as { rolsuper: boolean }[])[0]?.rolsuper === true;
    // Hosted owners such as the managed Postgres role are not superuser. Naming
    // NOSUPERUSER or NOBYPASSRLS then fails even when the API role is already safe.
    const attributes = ownerIsSuper
      ? 'LOGIN NOSUPERUSER NOBYPASSRLS INHERIT'
      : 'LOGIN INHERIT';
    const [statements] = await owner.query(
      `SELECT format('${verb} ROLE %I ${attributes} PASSWORD %L', :user, :verifier) AS sql`,
      { replacements: { user: this.user, verifier: ApiLogin.scramVerifier(this.#password) } },
    );
    await owner.query((statements as { sql: string }[])[0]!.sql);
    if (!ownerIsSuper) {
      const [safeRows] = await owner.query(
        'SELECT rolsuper OR rolbypassrls AS unsafe FROM pg_roles WHERE rolname = :user',
        { replacements: { user: this.user } },
      );
      if ((safeRows as { unsafe: boolean }[])[0]?.unsafe !== false) {
        throw new BackendError('internal', 'database.login', 'DATABASE_URL must name a role that cannot bypass row-level security.');
      }
    }
    const [grant] = await owner.query(
      "SELECT format('GRANT app_api TO %I', :user) AS sql",
      { replacements: { user: this.user } },
    );
    await owner.query((grant as { sql: string }[])[0]!.sql);
  }

  /**
   * SCRAM-SHA-256 verifier (RFC 5802, RFC 7677) in the format Postgres stores. The server only
   * ever receives the verifier, so a statement log never holds the clear-text password.
   */
  static scramVerifier(password: string, salt: Buffer = randomBytes(16)): string {
    const salted = pbkdf2Sync(password.normalize('NFKC'), salt, scramIterations, 32, 'sha256');
    const clientKey = createHmac('sha256', salted).update('Client Key').digest();
    const storedKey = createHash('sha256').update(clientKey).digest('base64');
    const serverKey = createHmac('sha256', salted).update('Server Key').digest('base64');
    return `SCRAM-SHA-256$${scramIterations}:${salt.toString('base64')}$${storedKey}:${serverKey}`;
  }

  /** Refuses to serve when the connection can bypass row-level security. */
  static async assertLeastPrivilege(connection: Sequelize): Promise<void> {
    const [rows] = await connection.query(
      'SELECT rolsuper OR rolbypassrls AS unsafe FROM pg_roles WHERE rolname = current_user',
    );
    if ((rows as { unsafe: boolean }[])[0]?.unsafe !== false) {
      throw new BackendError(
        'internal',
        'database.login',
        'The API refuses to start: its database role is a superuser or bypasses row-level security.',
      );
    }
  }
}
