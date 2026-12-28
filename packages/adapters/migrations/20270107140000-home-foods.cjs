// Spec 029 (T-040, FR-030): the foods the member has at home. One row for each food of the account,
// from the catalog or their own. Only the member reads them: no granted section of 021 does.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const statements = [
  `CREATE TABLE home_foods (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     food_id uuid REFERENCES foods (id) ON DELETE CASCADE,
     own_food_id uuid REFERENCES own_foods (id) ON DELETE CASCADE,
     created_at timestamptz NOT NULL DEFAULT now(),
     CHECK (num_nonnulls(food_id, own_food_id) = 1)
   )`,
  'CREATE UNIQUE INDEX home_foods_catalog ON home_foods (account_id, food_id) WHERE food_id IS NOT NULL',
  'CREATE UNIQUE INDEX home_foods_own ON home_foods (account_id, own_food_id) WHERE own_food_id IS NOT NULL',
  'CREATE INDEX home_foods_food ON home_foods (food_id)',
  'CREATE INDEX home_foods_own_food ON home_foods (own_food_id)',
  'GRANT SELECT, INSERT, DELETE ON home_foods TO app_customer',
  'ALTER TABLE home_foods ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE home_foods FORCE ROW LEVEL SECURITY',
  `CREATE POLICY home_foods_account ON home_foods TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE home_foods');
  },
};
