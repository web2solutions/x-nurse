// Terms of use and privacy policy versions with legal acceptance (003/FR-024; 001 "Legal
// acceptance"; decision 0019 item 4).
//
// - legal_documents: one row per published version of terms or privacy, in Portuguese and
//   English. Versions are immutable: there is no UPDATE or DELETE grant. A super admin publishes
//   through the use case, which numbers the version under a lock.
// - legal_acceptances: one row per account, document, and version. Earlier rows stay as the
//   history. The account accepts the current version at sign-up (app_auth inserts it in the
//   same transaction that creates the account) and again after each new version.
// - app_customer reads and inserts only its own acceptances (app.account_id).
// - The public reads the documents, so the site and the app show the same text.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const statements = [
  `CREATE TABLE legal_documents (
     kind text NOT NULL CHECK (kind IN ('terms', 'privacy')),
     version integer NOT NULL CHECK (version >= 1),
     body_pt text NOT NULL CHECK (char_length(btrim(body_pt)) BETWEEN 20 AND 100000),
     body_en text NOT NULL CHECK (char_length(btrim(body_en)) BETWEEN 20 AND 100000),
     change_note text CHECK (change_note IS NULL OR char_length(change_note) <= 500),
     published_at timestamptz NOT NULL,
     published_by uuid REFERENCES operators (id) ON DELETE SET NULL,
     PRIMARY KEY (kind, version)
   )`,
  `CREATE TABLE legal_acceptances (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     kind text NOT NULL,
     version integer NOT NULL,
     accepted_at timestamptz NOT NULL,
     PRIMARY KEY (account_id, kind, version),
     FOREIGN KEY (kind, version) REFERENCES legal_documents (kind, version)
   )`,
  'ALTER TABLE legal_acceptances ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE legal_acceptances FORCE ROW LEVEL SECURITY',
  `CREATE POLICY legal_acceptances_own ON legal_acceptances TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  `CREATE POLICY legal_acceptances_sign_up ON legal_acceptances FOR INSERT TO app_auth
     WITH CHECK (true)`,
  `CREATE POLICY legal_acceptances_operator ON legal_acceptances FOR SELECT TO app_operator
     USING (true)`,
  'GRANT SELECT ON legal_documents TO app_public, app_customer, app_auth',
  'GRANT SELECT, INSERT ON legal_documents TO app_operator',
  'GRANT SELECT, INSERT ON legal_acceptances TO app_customer',
  'GRANT INSERT ON legal_acceptances TO app_auth',
  'GRANT SELECT ON legal_acceptances TO app_operator',
];

const undo = ['DROP TABLE legal_acceptances', 'DROP TABLE legal_documents'];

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
