// Affiliates, clicks, commissions, and payouts (001 "Affiliate", 001/FR-037; 002/FR-020;
// 003/FR-016, FR-017; decision 0019 item 21). There is no price coupon.
//
// - affiliates: one per account, with a public code; the link is built from the app origin.
// - affiliate_clicks: moment and affiliate only, never health data.
// - affiliate_commissions: created when someone signs up through the link. pending, approved,
//   rejected (reason required), or paid (moment required).
// - affiliate_payouts: requested by the affiliate. requested, approved, rejected (reason
//   required), or paid (payment moment and external reference required).
// - The database enforces each state's required fields; the use case enforces the transitions
//   under a row lock. app_operator reads everything and updates only the decision columns.

const money = 'amount_cents integer NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000)';

const statements = [
  `CREATE TABLE affiliates (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE,
     code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(code) BETWEEN 3 AND 32),
     created_at timestamptz NOT NULL
   )`,
  `CREATE TABLE affiliate_clicks (
     id uuid PRIMARY KEY,
     affiliate_id uuid NOT NULL REFERENCES affiliates (id) ON DELETE CASCADE,
     clicked_at timestamptz NOT NULL
   )`,
  'CREATE INDEX affiliate_clicks_affiliate ON affiliate_clicks (affiliate_id, clicked_at DESC)',
  `CREATE TABLE affiliate_commissions (
     id uuid PRIMARY KEY,
     affiliate_id uuid NOT NULL REFERENCES affiliates (id) ON DELETE CASCADE,
     referred_account_id uuid UNIQUE REFERENCES accounts (id) ON DELETE SET NULL,
     ${money},
     origin text NOT NULL DEFAULT 'sign_up' CHECK (origin IN ('sign_up')),
     created_at timestamptz NOT NULL,
     state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'approved', 'rejected', 'paid')),
     rejection_reason text CHECK (rejection_reason IS NULL OR char_length(btrim(rejection_reason)) BETWEEN 5 AND 500),
     decided_at timestamptz,
     decided_by uuid REFERENCES operators (id) ON DELETE SET NULL,
     paid_at timestamptz,
     CHECK (state <> 'rejected' OR rejection_reason IS NOT NULL),
     CHECK (state <> 'paid' OR paid_at IS NOT NULL)
   )`,
  'CREATE INDEX affiliate_commissions_affiliate ON affiliate_commissions (affiliate_id, created_at DESC)',
  `CREATE TABLE affiliate_payouts (
     id uuid PRIMARY KEY,
     affiliate_id uuid NOT NULL REFERENCES affiliates (id) ON DELETE CASCADE,
     ${money},
     requested_at timestamptz NOT NULL,
     state text NOT NULL DEFAULT 'requested' CHECK (state IN ('requested', 'approved', 'rejected', 'paid')),
     rejection_reason text CHECK (rejection_reason IS NULL OR char_length(btrim(rejection_reason)) BETWEEN 5 AND 500),
     decided_at timestamptz,
     decided_by uuid REFERENCES operators (id) ON DELETE SET NULL,
     paid_at timestamptz,
     external_reference text CHECK (external_reference IS NULL OR char_length(btrim(external_reference)) BETWEEN 3 AND 120),
     CHECK (state <> 'rejected' OR rejection_reason IS NOT NULL),
     CHECK (state <> 'paid' OR (paid_at IS NOT NULL AND external_reference IS NOT NULL))
   )`,
  'CREATE INDEX affiliate_payouts_affiliate ON affiliate_payouts (affiliate_id, requested_at DESC)',
  'GRANT SELECT ON affiliates, affiliate_clicks, affiliate_commissions, affiliate_payouts TO app_operator',
  `GRANT UPDATE (state, rejection_reason, decided_at, decided_by, paid_at)
     ON affiliate_commissions TO app_operator`,
  `GRANT UPDATE (state, rejection_reason, decided_at, decided_by, paid_at, external_reference)
     ON affiliate_payouts TO app_operator`,
];

const undo = [
  'DROP TABLE affiliate_payouts',
  'DROP TABLE affiliate_commissions',
  'DROP TABLE affiliate_clicks',
  'DROP TABLE affiliates',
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
