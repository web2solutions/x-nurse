// Spec 025 (XNU-290): prescription suggestions, Coach consent, and professional credentials.
// Suggestion tables are read by the member. Coach and professional writes run as app_auth
// after the application checks consent or access in force.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const kinds = "('physician', 'nutrologist', 'nutritionist', 'personal-trainer')";

const statements = [
  `ALTER TABLE professional_accounts
     ADD COLUMN kind text CHECK (kind IS NULL OR kind IN ${kinds}),
     ADD COLUMN country text CHECK (country IS NULL OR char_length(country) BETWEEN 2 AND 56),
     ADD COLUMN authority text CHECK (authority IS NULL OR char_length(authority) BETWEEN 2 AND 80)`,
  `CREATE TABLE coach_accounts (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     declared_at timestamptz NOT NULL
   )`,
  `CREATE TABLE coach_links (
     id uuid PRIMARY KEY,
     coach_account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     client_account_id uuid REFERENCES accounts (id) ON DELETE CASCADE,
     client_email text NOT NULL CHECK (client_email = lower(client_email)),
     state text NOT NULL CHECK (state IN ('invited', 'consented', 'withdrawn')),
     created_at timestamptz NOT NULL,
     consented_at timestamptz,
     ended_at timestamptz
   )`,
  'CREATE UNIQUE INDEX coach_links_open ON coach_links (coach_account_id, client_email) WHERE state <> \'withdrawn\'',
  `CREATE TABLE prescription_suggestions (
     id uuid PRIMARY KEY,
     member_account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     author_kind text NOT NULL CHECK (author_kind IN ('platform', 'coach', 'professional')),
     author_id uuid,
     author_name text NOT NULL,
     author_detail text NOT NULL DEFAULT '',
     body jsonb NOT NULL,
     state text NOT NULL CHECK (state IN ('open', 'accepted', 'dismissed')),
     created_at timestamptz NOT NULL,
     decided_at timestamptz
   )`,
  'CREATE INDEX prescription_suggestions_member ON prescription_suggestions (member_account_id, created_at DESC)',
  `CREATE TABLE prescription_acceptances (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     diet_slug text,
     target_calories integer,
     training_load_kg numeric(6,3),
     accepted_at timestamptz NOT NULL
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON coach_accounts, coach_links, prescription_suggestions, prescription_acceptances TO app_auth',
  'GRANT SELECT, INSERT, UPDATE ON coach_accounts, coach_links, prescription_suggestions, prescription_acceptances TO app_customer',
  'GRANT SELECT, INSERT ON nutrition_grant_reads TO app_auth',
  'GRANT SELECT ON nutrition_grants TO app_auth',
  'GRANT SELECT ON diet_menus, catalog_recipes, products TO app_customer',
  `CREATE POLICY nutrition_grant_reads_auth ON nutrition_grant_reads TO app_auth
     USING (true) WITH CHECK (true)`,
  'ALTER TABLE coach_accounts ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE coach_accounts FORCE ROW LEVEL SECURITY',
  'CREATE POLICY coach_accounts_auth ON coach_accounts TO app_auth USING (true) WITH CHECK (true)',
  `CREATE POLICY coach_accounts_member ON coach_accounts TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  'ALTER TABLE coach_links ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE coach_links FORCE ROW LEVEL SECURITY',
  `CREATE POLICY coach_links_auth ON coach_links TO app_auth USING (true) WITH CHECK (true)`,
  `CREATE POLICY coach_links_party ON coach_links TO app_customer
     USING (coach_account_id = ${accountScope} OR client_account_id = ${accountScope})
     WITH CHECK (coach_account_id = ${accountScope} OR client_account_id = ${accountScope})`,
  'ALTER TABLE prescription_suggestions ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE prescription_suggestions FORCE ROW LEVEL SECURITY',
  'CREATE POLICY prescription_suggestions_auth ON prescription_suggestions TO app_auth USING (true) WITH CHECK (true)',
  `CREATE POLICY prescription_suggestions_member ON prescription_suggestions TO app_customer
     USING (member_account_id = ${accountScope})
     WITH CHECK (member_account_id = ${accountScope})`,
  'ALTER TABLE prescription_acceptances ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE prescription_acceptances FORCE ROW LEVEL SECURITY',
  'CREATE POLICY prescription_acceptances_auth ON prescription_acceptances TO app_auth USING (true) WITH CHECK (true)',
  `CREATE POLICY prescription_acceptances_member ON prescription_acceptances TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await [
      'DROP TABLE prescription_acceptances',
      'DROP TABLE prescription_suggestions',
      'DROP TABLE coach_links',
      'DROP TABLE coach_accounts',
      'DROP POLICY IF EXISTS nutrition_grant_reads_auth ON nutrition_grant_reads',
      'ALTER TABLE professional_accounts DROP COLUMN authority, DROP COLUMN country, DROP COLUMN kind',
    ].reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },
};
