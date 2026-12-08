// Customer sign-up and sessions (S1, 002/FR-026, FR-027, FR-030; decision 0006).
//
// Sign-in looks an account up by e-mail before any group is known, so the auth tables are read
// only through app_auth, a role the API switches to for the auth use cases alone. app_customer
// sees and deletes its own group's accounts (001 account deletion) and never a password hash,
// a token, or a session.

const groupScope = "NULLIF(current_setting('app.group_id', true), '')::uuid";

const statements = [
  'CREATE ROLE app_auth NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS',
  'GRANT app_auth TO app_api WITH INHERIT FALSE',

  `ALTER TABLE accounts
     ADD COLUMN email text NOT NULL,
     ADD COLUMN time_zone text NOT NULL,
     ADD COLUMN email_confirmed_at timestamptz,
     ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
     ADD CONSTRAINT accounts_email_lower CHECK (email = lower(email) AND position('@' in email) > 1)`,
  'CREATE UNIQUE INDEX accounts_email ON accounts (email)',
  'REVOKE ALL ON accounts FROM app_customer',
  'GRANT SELECT, DELETE ON accounts TO app_customer',
  'GRANT SELECT, INSERT, UPDATE ON accounts TO app_auth',
  'ALTER TABLE accounts ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE accounts FORCE ROW LEVEL SECURITY',
  `CREATE POLICY accounts_group ON accounts TO app_customer
     USING (group_id = ${groupScope})`,
  'CREATE POLICY accounts_auth ON accounts TO app_auth USING (true) WITH CHECK (true)',

  'GRANT SELECT, INSERT ON groups TO app_auth',
  'CREATE POLICY groups_auth ON groups TO app_auth USING (true) WITH CHECK (true)',

  `CREATE TABLE account_credentials (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     password_hash text NOT NULL,
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE account_tokens (
     hash text PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     kind text NOT NULL CHECK (kind IN ('confirmation', 'recovery')),
     expires_at timestamptz NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE sessions (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     family_id uuid NOT NULL,
     refresh_hash text NOT NULL UNIQUE,
     signed_in_at timestamptz NOT NULL,
     last_used_at timestamptz NOT NULL,
     replaced_at timestamptz,
     revoked_at timestamptz,
     user_agent text NOT NULL DEFAULT ''
   )`,
  'CREATE INDEX sessions_family ON sessions (family_id)',
  'CREATE INDEX sessions_account ON sessions (account_id)',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON account_credentials, account_tokens, sessions TO app_auth',
  'GRANT INSERT ON audit_events TO app_auth',
];

// Roles are cluster-wide, not per-database: a second database on the same server (the
// isolated e2e databases of XNU-135) already has them. Create only when missing.
async function roleExists(context, role) {
  const [rows] = await context.sequelize.query(
    'SELECT 1 FROM pg_roles WHERE rolname = :role',
    { replacements: { role } },
  );
  return rows.length > 0;
}

module.exports = {
  async up({ context }) {
    const [createRole, ...rest] = statements;
    const batch = (await roleExists(context, 'app_auth')) ? rest : [createRole, ...rest];
    await batch.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    const undo = [
      'REVOKE INSERT ON audit_events FROM app_auth',
      'DROP TABLE sessions',
      'DROP TABLE account_tokens',
      'DROP TABLE account_credentials',
      'DROP POLICY groups_auth ON groups',
      'REVOKE SELECT, INSERT ON groups FROM app_auth',
      'DROP POLICY accounts_auth ON accounts',
      'DROP POLICY accounts_group ON accounts',
      'ALTER TABLE accounts NO FORCE ROW LEVEL SECURITY',
      'ALTER TABLE accounts DISABLE ROW LEVEL SECURITY',
      'REVOKE ALL ON accounts FROM app_auth',
      'REVOKE ALL ON accounts FROM app_customer',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON accounts TO app_customer',
      'DROP INDEX accounts_email',
      `ALTER TABLE accounts
         DROP CONSTRAINT accounts_email_lower,
         DROP COLUMN created_at,
         DROP COLUMN email_confirmed_at,
         DROP COLUMN time_zone,
         DROP COLUMN email`,
      'DROP ROLE app_auth',
    ];
    await undo.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },
};
