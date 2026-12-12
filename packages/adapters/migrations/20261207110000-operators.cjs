// Operators and their sessions (S1 part 2, 003/FR-002, AC-002.1 to AC-002.4).
//
// Operators are created by the owner tool `bun run operator:create`, which runs as the migration
// owner. The API reads and updates them only as app_auth. The second-factor secret is stored
// sealed with AES-256-GCM under OPERATOR_SECRET_KEY, never in clear text. totp_last_step makes
// each code single-use. Sessions keep only a hash of the bearer token and end after 30 minutes
// without action.

const roles = "ARRAY['super admin', 'catalog editor', 'support', 'affiliate finance']::text[]";

const statements = [
  `CREATE TABLE operators (
     id uuid PRIMARY KEY,
     email text NOT NULL UNIQUE CHECK (email = lower(email) AND position('@' in email) > 1),
     password_hash text NOT NULL,
     roles text[] NOT NULL CHECK (cardinality(roles) > 0 AND roles <@ ${roles}),
     totp_secret_sealed text,
     totp_last_step bigint,
     pending_secret_sealed text,
     pending_ticket_hash text UNIQUE,
     pending_expires_at timestamptz,
     created_at timestamptz NOT NULL DEFAULT now(),
     disabled_at timestamptz
   )`,
  `CREATE TABLE operator_sessions (
     token_hash text PRIMARY KEY,
     operator_id uuid NOT NULL REFERENCES operators (id) ON DELETE CASCADE,
     created_at timestamptz NOT NULL,
     last_used_at timestamptz NOT NULL,
     ended_at timestamptz
   )`,
  'CREATE INDEX operator_sessions_operator ON operator_sessions (operator_id)',
  'GRANT SELECT ON operators TO app_auth',
  `GRANT UPDATE (totp_secret_sealed, totp_last_step, pending_secret_sealed, pending_ticket_hash,
     pending_expires_at) ON operators TO app_auth`,
  'GRANT SELECT, INSERT, UPDATE ON operator_sessions TO app_auth',
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE operator_sessions');
    await context.sequelize.query('DROP TABLE operators');
  },
};
