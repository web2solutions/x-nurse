import type { Sequelize } from 'sequelize';

const rolePattern = /^[a-z_][a-z0-9_]{0,62}$/u;

/** The database login of the API, taken from DATABASE_URL and kept least-privileged. */
export default class ApiLogin {
  readonly user: string;

  readonly #password: string;

  constructor(databaseUrl: string) {
    const url = new URL(databaseUrl);
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    if (!rolePattern.test(user)) {
      throw new Error('DATABASE_URL must name a lower-case role for the API.');
    }
    if (password.length < 12) {
      throw new Error('DATABASE_URL must carry a password of at least 12 characters.');
    }
    this.user = user;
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
      throw new Error('DATABASE_URL must use another role than MIGRATION_DATABASE_URL.');
    }
    const verb = state?.found ? 'ALTER' : 'CREATE';
    const [statements] = await owner.query(
      `SELECT format('${verb} ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS INHERIT PASSWORD %L', :user, :password) AS sql`,
      { replacements: { user: this.user, password: this.#password } },
    );
    await owner.query((statements as { sql: string }[])[0]!.sql);
    const [grant] = await owner.query(
      "SELECT format('GRANT app_api TO %I', :user) AS sql",
      { replacements: { user: this.user } },
    );
    await owner.query((grant as { sql: string }[])[0]!.sql);
  }

  /** Refuses to serve when the connection can bypass row-level security. */
  static async assertLeastPrivilege(connection: Sequelize): Promise<void> {
    const [rows] = await connection.query(
      'SELECT rolsuper OR rolbypassrls AS unsafe FROM pg_roles WHERE rolname = current_user',
    );
    if ((rows as { unsafe: boolean }[])[0]?.unsafe !== false) {
      throw new Error(
        'The API refuses to start: its database role is a superuser or bypasses row-level security.',
      );
    }
  }
}
