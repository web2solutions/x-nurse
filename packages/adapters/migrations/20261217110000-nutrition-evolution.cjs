// Spec 014, delivery 1, evolution (XNU-186): the marks a member writes on the timeline and the
// optional target weight. The text of a mark is free text about health, so it is sealed like
// the other health fields (002/NFR-001).

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const statements = [
  `CREATE TABLE timeline_marks (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     text_sealed text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX timeline_marks_account ON timeline_marks (account_id, local_day)',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON timeline_marks TO app_customer',
  'ALTER TABLE timeline_marks ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE timeline_marks FORCE ROW LEVEL SECURITY',
  `CREATE POLICY timeline_marks_account ON timeline_marks TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,

  // The day the target weight was set says which records can reach it (014/FR-026).
  `ALTER TABLE nutrition_goals
     ADD COLUMN weight_kg numeric(5,2) CHECK (weight_kg > 0 AND weight_kg <= 700),
     ADD COLUMN weight_set_on date,
     ADD CONSTRAINT nutrition_goals_weight_day
       CHECK ((weight_kg IS NULL) = (weight_set_on IS NULL))`,
];

const undo = [
  `ALTER TABLE nutrition_goals
     DROP CONSTRAINT nutrition_goals_weight_day,
     DROP COLUMN weight_kg,
     DROP COLUMN weight_set_on`,
  'DROP TABLE timeline_marks',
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
