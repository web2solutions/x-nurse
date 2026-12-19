// Spec 021, delivery 2 (XNU-188): whether the member accepted the notice of the meal photo, and
// how many photos went out on the last day of use. No photo and no proposal is stored.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const statements = [
  `CREATE TABLE meal_photo_access (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     accepted_at timestamptz,
     used_day date,
     used integer NOT NULL DEFAULT 0 CHECK (used >= 0)
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON meal_photo_access TO app_customer',
  'ALTER TABLE meal_photo_access ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE meal_photo_access FORCE ROW LEVEL SECURITY',
  `CREATE POLICY meal_photo_access_account ON meal_photo_access TO app_customer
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
    await context.sequelize.query('DROP TABLE meal_photo_access');
  },
};
