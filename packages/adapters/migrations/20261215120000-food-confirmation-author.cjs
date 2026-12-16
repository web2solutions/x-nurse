// Food confirmation author (008 entity table "Food confirmation"; decision 0019 item 14;
// XNU-172).
//
// - confirmed_by: the operator who confirmed the field. Rows written before this column keep
//   NULL: their author was never recorded and is not invented now.
// - confirmed_at already exists. The store no longer deletes and re-inserts the confirmation
//   rows on every save, so the moment is the real first confirmation from now on.
// - app_operator keeps full access. The member and public roles keep reading the confirmation
//   itself (food_id, field, confirmed_at) but never the operator id: the operator identity is
//   backoffice-only, the same rule the audit read applies.

const statements = [
  `ALTER TABLE food_confirmations
     ADD COLUMN confirmed_by uuid REFERENCES operators (id) ON DELETE SET NULL`,
  'REVOKE SELECT ON food_confirmations FROM app_customer, app_public',
  `GRANT SELECT (food_id, field, confirmed_at) ON food_confirmations
     TO app_customer, app_public`,
];

const undo = [
  'REVOKE SELECT (food_id, field, confirmed_at) ON food_confirmations FROM app_customer, app_public',
  'GRANT SELECT ON food_confirmations TO app_customer, app_public',
  'ALTER TABLE food_confirmations DROP COLUMN confirmed_by',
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
