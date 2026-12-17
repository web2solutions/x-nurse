// Spec 014, delivery 2, assessment (XNU-194): what the member tells about their own history,
// allergies, restrictions, routine, and goal. It is free text about health, so the whole answer
// is sealed in one column like the other health fields (002/NFR-001, 014/FR-048).

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const statements = [
  `CREATE TABLE nutrition_assessments (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     answers_sealed text NOT NULL,
     updated_on date NOT NULL
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON nutrition_assessments TO app_customer',
  'ALTER TABLE nutrition_assessments ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE nutrition_assessments FORCE ROW LEVEL SECURITY',
  `CREATE POLICY nutrition_assessments_account ON nutrition_assessments TO app_customer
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
    await context.sequelize.query('DROP TABLE nutrition_assessments');
  },
};
