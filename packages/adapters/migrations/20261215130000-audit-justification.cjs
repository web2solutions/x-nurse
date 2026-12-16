// Audit justification (decision 0019 item 5; XNU-168).
//
// - audit_events gains `justification`: required by the application for a health-data reveal,
//   an account or member deletion, and a manual exchange rate; NULL for every other action.
// - The length bound matches the input validation of the three flows (10 to 500). The database
//   does not enforce requiredness per action: a refused attempt must be auditable even when the
//   flow never learned the justification, so the rule lives in the use cases.
// - audit_events stays append-only; the new column rides the existing INSERT grant.

const statements = [
  `ALTER TABLE audit_events
     ADD COLUMN justification text
       CHECK (justification IS NULL OR char_length(btrim(justification)) BETWEEN 10 AND 500)`,
];

const undo = [
  'ALTER TABLE audit_events DROP COLUMN justification',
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
