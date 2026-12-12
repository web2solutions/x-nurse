// The affiliate's own side (001/FR-037, 002/FR-020, XNU-157).
//
// - backoffice_settings gains the commission per sign-up in cents. 0, the default, means no
//   commission is created until finance sets an amount.
// - Row-level security on the four affiliate tables: an account reads its own affiliate, clicks,
//   commissions and payouts, activates its code and requests payouts; the operator reads all;
//   the public role records a click by code (it sees only id and code); the auth role creates
//   the commission in the sign-up transaction.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";
const ownAffiliate = `affiliate_id IN (SELECT id FROM affiliates WHERE account_id = ${accountScope})`;
const tables = ['affiliates', 'affiliate_clicks', 'affiliate_commissions', 'affiliate_payouts'];

const statements = [
  `ALTER TABLE backoffice_settings ADD COLUMN affiliate_commission_cents integer NOT NULL DEFAULT 0
     CHECK (affiliate_commission_cents BETWEEN 0 AND 100000)`,
  'GRANT UPDATE (affiliate_commission_cents) ON backoffice_settings TO app_operator',
  // The sign-up commission insert reads the amount of the single settings row: both columns.
  'GRANT SELECT (id, affiliate_commission_cents) ON backoffice_settings TO app_auth',
  ...tables.map((table) => `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`),
  ...tables.map((table) => `CREATE POLICY ${table}_operator ON ${table} TO app_operator
     USING (true) WITH CHECK (true)`),
  `CREATE POLICY affiliates_customer ON affiliates TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  'CREATE POLICY affiliates_public ON affiliates TO app_public, app_auth USING (true)',
  `CREATE POLICY affiliate_clicks_customer ON affiliate_clicks TO app_customer
     USING (${ownAffiliate})`,
  'CREATE POLICY affiliate_clicks_public ON affiliate_clicks FOR INSERT TO app_public WITH CHECK (true)',
  `CREATE POLICY affiliate_commissions_customer ON affiliate_commissions TO app_customer
     USING (${ownAffiliate})`,
  `CREATE POLICY affiliate_commissions_auth ON affiliate_commissions FOR INSERT TO app_auth
     WITH CHECK (true)`,
  `CREATE POLICY affiliate_payouts_customer ON affiliate_payouts TO app_customer
     USING (${ownAffiliate}) WITH CHECK (${ownAffiliate} AND state = 'requested')`,
  'GRANT SELECT, INSERT ON affiliates TO app_customer',
  'GRANT SELECT ON affiliate_clicks, affiliate_commissions TO app_customer',
  'GRANT SELECT, INSERT ON affiliate_payouts TO app_customer',
  'GRANT SELECT (id, code) ON affiliates TO app_public, app_auth',
  'GRANT INSERT ON affiliate_clicks TO app_public',
  'GRANT INSERT ON affiliate_commissions TO app_auth',
];

const undo = [
  'REVOKE INSERT ON affiliate_commissions FROM app_auth',
  'REVOKE INSERT ON affiliate_clicks FROM app_public',
  'REVOKE SELECT (id, code) ON affiliates FROM app_public, app_auth',
  'REVOKE SELECT, INSERT ON affiliate_payouts FROM app_customer',
  'REVOKE SELECT ON affiliate_clicks, affiliate_commissions FROM app_customer',
  'REVOKE SELECT, INSERT ON affiliates FROM app_customer',
  'DROP POLICY affiliate_payouts_customer ON affiliate_payouts',
  'DROP POLICY affiliate_commissions_auth ON affiliate_commissions',
  'DROP POLICY affiliate_commissions_customer ON affiliate_commissions',
  'DROP POLICY affiliate_clicks_public ON affiliate_clicks',
  'DROP POLICY affiliate_clicks_customer ON affiliate_clicks',
  'DROP POLICY affiliates_public ON affiliates',
  'DROP POLICY affiliates_customer ON affiliates',
  ...tables.map((table) => `DROP POLICY ${table}_operator ON ${table}`),
  ...tables.map((table) => `ALTER TABLE ${table} DISABLE ROW LEVEL SECURITY`),
  'REVOKE SELECT (id, affiliate_commission_cents) ON backoffice_settings FROM app_auth',
  'REVOKE UPDATE (affiliate_commission_cents) ON backoffice_settings FROM app_operator',
  'ALTER TABLE backoffice_settings DROP COLUMN affiliate_commission_cents',
];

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
