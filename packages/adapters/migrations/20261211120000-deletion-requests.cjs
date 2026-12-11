// Deletion requests (003/FR-013, AC-013.1; 002/FR-017; decision 0019 items 5 and 6). Support
// records an account deletion with a reason; the account confirms by an e-mailed link; support
// then completes it, which closes the account through the existing 002/FR-017 path.
//
// - States: pending_confirmation, confirmed, completed, cancelled, expired. An unconfirmed
//   request expires 7 days after it was made.
// - Exactly one requester: the account (requested_via app) or an operator (requested_via
//   support).
// - The account e-mail is kept only while the request is open, to send the link and to check
//   the typed confirmation; completion and cancellation clear it. The audit keeps who asked.
// - app_operator reads and writes requests; app_auth may only confirm one by its token hash.

const statements = [
  `CREATE TABLE deletion_requests (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL,
     account_email text CHECK (account_email IS NULL OR char_length(account_email) <= 254),
     state text NOT NULL DEFAULT 'pending_confirmation'
       CHECK (state IN ('pending_confirmation', 'confirmed', 'completed', 'cancelled', 'expired')),
     reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
     requested_by_account uuid,
     requested_by_operator uuid REFERENCES operators (id),
     requested_via text NOT NULL CHECK (requested_via IN ('app', 'support')),
     token_hash text UNIQUE,
     requested_at timestamptz NOT NULL,
     expires_at timestamptz NOT NULL,
     confirmed_at timestamptz,
     closed_at timestamptz,
     closed_by uuid REFERENCES operators (id),
     CHECK ((requested_by_account IS NULL) <> (requested_by_operator IS NULL)),
     CHECK ((requested_via = 'app') = (requested_by_account IS NOT NULL)),
     CHECK (expires_at > requested_at),
     CHECK (state NOT IN ('completed', 'cancelled', 'expired')
       OR (account_email IS NULL AND token_hash IS NULL)),
     CHECK (state NOT IN ('confirmed', 'completed') OR confirmed_at IS NOT NULL)
   )`,
  `CREATE UNIQUE INDEX deletion_requests_open ON deletion_requests (account_id)
     WHERE state IN ('pending_confirmation', 'confirmed')`,
  'CREATE INDEX deletion_requests_recent ON deletion_requests (requested_at DESC)',
  'GRANT SELECT, INSERT, UPDATE ON deletion_requests TO app_operator',
  'GRANT SELECT (id, state, token_hash, expires_at) ON deletion_requests TO app_auth',
  'GRANT UPDATE (state, confirmed_at) ON deletion_requests TO app_auth',
];

const undo = ['DROP TABLE deletion_requests'];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
  },
};
