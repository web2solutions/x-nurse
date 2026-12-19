// Spec 021, delivery 1 (XNU-188): the barcode of an own food, and when its label was saved.
// Older foods take the moment they were created, the only one that was recorded.

const statements = [
  `ALTER TABLE own_foods
     ADD COLUMN barcode text CHECK (barcode ~ '^([0-9]{8}|[0-9]{13})$'),
     ADD COLUMN label_saved_at timestamptz`,
  'ALTER TABLE own_foods NO FORCE ROW LEVEL SECURITY',
  'UPDATE own_foods SET label_saved_at = created_at',
  'ALTER TABLE own_foods FORCE ROW LEVEL SECURITY',
  `ALTER TABLE own_foods
     ALTER COLUMN label_saved_at SET DEFAULT now(),
     ALTER COLUMN label_saved_at SET NOT NULL`,
  `CREATE UNIQUE INDEX own_foods_barcode ON own_foods (account_id, barcode)
     WHERE barcode IS NOT NULL`,
];

const undo = [
  'DROP INDEX own_foods_barcode',
  'ALTER TABLE own_foods DROP COLUMN barcode, DROP COLUMN label_saved_at',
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
