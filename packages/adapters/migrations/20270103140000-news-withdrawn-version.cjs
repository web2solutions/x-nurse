// A withdrawn news version does not return to the public (XNU-323; 003/AC-010.2). The public
// policy reads `scheduled` entries, so scheduling version 2 of a withdrawn entry exposed
// version 1 again. The entry now keeps the last version an operator withdrew, and the public
// read ignores versions up to it. Publications stay immutable history.
//
// An entry that was withdrawn and scheduled again before this migration keeps no trace of the
// withdrawal, so it starts at 0. Withdrawing it once more records the version.

const statements = [
  'ALTER TABLE news_items ADD COLUMN withdrawn_version integer NOT NULL DEFAULT 0 CHECK (withdrawn_version >= 0)',
  `UPDATE news_items n SET withdrawn_version = (
     SELECT COALESCE(max(p.version), 0) FROM publications p
      WHERE p.kind = 'news' AND p.entry_id = n.id)
    WHERE n.state = 'withdrawn'`,
  'GRANT SELECT (withdrawn_version) ON news_items TO app_public',
];

const undo = ['ALTER TABLE news_items DROP COLUMN withdrawn_version'];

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
