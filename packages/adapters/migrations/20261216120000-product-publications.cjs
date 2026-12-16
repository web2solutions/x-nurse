// Product publications (003/FR-009, AC-009.1; decision 0019 item 13): a product publish also
// writes an immutable publication row holding the content snapshot, so the catalog keeps the
// version, who published, and when; restoring copies an earlier version into the working copy
// as a draft and the publications do not change. The publications table already holds
// term/article/news; the kind check opens to 'product'.

const statements = [
  'ALTER TABLE publications DROP CONSTRAINT publications_kind_check',
  `ALTER TABLE publications ADD CONSTRAINT publications_kind_check
     CHECK (kind IN ('term', 'article', 'news', 'product'))`,
];

const undo = [
  'ALTER TABLE publications DROP CONSTRAINT publications_kind_check',
  `ALTER TABLE publications ADD CONSTRAINT publications_kind_check
     CHECK (kind IN ('term', 'article', 'news'))`,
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
