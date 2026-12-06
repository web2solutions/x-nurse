// Customer sign-in columns. Accounts stay without row-level security, matching
// 20261129120000: the e-mail is looked up before a group is known. Groups keep
// the group policy. The API login is app_customer and is not a bypass role.

const accountColumns = [
  'confirmation_mode',
  'time_zone',
  'display_name',
  'google_subject',
  'email_confirmed',
  'password_hash',
  'email',
];

async function run(context, statements) {
  await statements.reduce(async (previous, statement) => {
    await previous;
    await context.sequelize.query(statement);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    await run(context, [
      'ALTER TABLE accounts ADD COLUMN email text',
      'UPDATE accounts SET email = CAST(id AS text) WHERE email IS NULL',
      'ALTER TABLE accounts ALTER COLUMN email SET NOT NULL',
      'ALTER TABLE accounts ADD COLUMN password_hash text',
      'ALTER TABLE accounts ADD COLUMN email_confirmed boolean',
      'UPDATE accounts SET email_confirmed = false WHERE email_confirmed IS NULL',
      'ALTER TABLE accounts ALTER COLUMN email_confirmed SET NOT NULL',
      'ALTER TABLE accounts ADD COLUMN google_subject text',
      'ALTER TABLE accounts ADD COLUMN display_name text',
      "UPDATE accounts SET display_name = '' WHERE display_name IS NULL",
      'ALTER TABLE accounts ALTER COLUMN display_name SET NOT NULL',
      'ALTER TABLE accounts ADD COLUMN time_zone text',
      "UPDATE accounts SET time_zone = 'UTC' WHERE time_zone IS NULL",
      'ALTER TABLE accounts ALTER COLUMN time_zone SET NOT NULL',
      'ALTER TABLE accounts ADD COLUMN confirmation_mode text',
      "UPDATE accounts SET confirmation_mode = 'manual' WHERE confirmation_mode IS NULL",
      'ALTER TABLE accounts ALTER COLUMN confirmation_mode SET NOT NULL',
      'CREATE UNIQUE INDEX accounts_email_unique ON accounts (email)',
      'CREATE UNIQUE INDEX accounts_google_subject_unique ON accounts (google_subject)',
      'ALTER TABLE groups ADD COLUMN name text',
      'UPDATE groups SET name = CAST(id AS text) WHERE name IS NULL',
      'ALTER TABLE groups ALTER COLUMN name SET NOT NULL',
      'ALTER TABLE groups ADD COLUMN time_zone text',
      "UPDATE groups SET time_zone = 'UTC' WHERE time_zone IS NULL",
      'ALTER TABLE groups ALTER COLUMN time_zone SET NOT NULL',
      'ALTER TABLE groups ADD COLUMN confirmation_mode text',
      "UPDATE groups SET confirmation_mode = 'manual' WHERE confirmation_mode IS NULL",
      'ALTER TABLE groups ALTER COLUMN confirmation_mode SET NOT NULL',
      `CREATE TABLE auth_tokens (
        hash text PRIMARY KEY,
        account_id uuid NOT NULL,
        kind text NOT NULL,
        expires_at timestamptz NOT NULL
      )`,
      'GRANT SELECT, INSERT, UPDATE, DELETE ON auth_tokens TO app_customer',
      `CREATE TABLE mail_outbox (
        id uuid PRIMARY KEY,
        recipient text NOT NULL,
        kind text NOT NULL,
        created_at timestamptz NOT NULL
      )`,
      'GRANT SELECT, INSERT ON mail_outbox TO app_customer',
      'GRANT USAGE ON SCHEMA public TO app_customer',
      'ALTER ROLE app_customer WITH NOSUPERUSER NOBYPASSRLS NOINHERIT LOGIN',
    ]);
  },

  async down({ context }) {
    await run(context, [
      'REVOKE ALL ON SCHEMA public FROM app_customer',
      'ALTER ROLE app_customer WITH NOLOGIN',
      'DROP TABLE IF EXISTS mail_outbox',
      'DROP TABLE IF EXISTS auth_tokens',
      'DROP INDEX IF EXISTS accounts_google_subject_unique',
      'DROP INDEX IF EXISTS accounts_email_unique',
      ...accountColumns.map((column) => `ALTER TABLE accounts DROP COLUMN ${column}`),
      'ALTER TABLE groups DROP COLUMN confirmation_mode',
      'ALTER TABLE groups DROP COLUMN time_zone',
      'ALTER TABLE groups DROP COLUMN name',
    ]);
  },
};
