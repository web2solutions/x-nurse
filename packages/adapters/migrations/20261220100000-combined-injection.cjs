// Combined injection (001/FR-039, AC-039.1): several uses of the same member at the same time
// form one shot — one deduction per product, one site, one note. The injection group is the
// shot's record (spec 001 §8: identifier, member, time, two or more included uses, one site,
// optional note); every usage entry of the shot points at it, so the entries "point to the
// same group". The note is a health field sealed before it is written (002/NFR-001), like
// the dose notes.

const statements = [
  `CREATE TABLE injection_groups (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
     member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
     site_id uuid REFERENCES injection_sites (id) ON DELETE SET NULL,
     note text,
     occurred_at timestamptz NOT NULL
   )`,
  'CREATE INDEX injection_groups_group ON injection_groups (group_id, occurred_at)',
  `ALTER TABLE usage_logs
     ADD COLUMN injection_group_id uuid REFERENCES injection_groups (id) ON DELETE CASCADE`,
  'CREATE INDEX usage_logs_injection_group ON usage_logs (injection_group_id)',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON injection_groups TO app_customer',
  'ALTER TABLE injection_groups ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE injection_groups FORCE ROW LEVEL SECURITY',
  `CREATE POLICY injection_groups_group ON injection_groups TO app_customer
     USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
     WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)`,
];

const undo = [
  'ALTER TABLE usage_logs DROP COLUMN injection_group_id',
  'DROP TABLE IF EXISTS injection_groups',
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
