// News item states aligned with decision 0019 item 16 (XNU-173; 001/FR-036, 003/FR-010). News
// holds its own lifecycle — draft, scheduled, published, withdrawn — instead of sharing the
// terms/articles state, and the withdrawal moment is stored. Glossary terms and guide articles
// keep draft, published, archived.
//
// - `archived` news becomes `withdrawn`, with the withdrawal moment it already had implicitly
//   as its last update. The data moves BEFORE the new check goes in, because neither the old
//   check knows `withdrawn` nor the new one knows `archived`.
// - The drops are IF EXISTS: databases migrated before the editorial check landed (local and
//   staging drift) have no constraint to drop, and the migration must run there too.
// - The public policy also reads `scheduled` entries: a scheduled item goes on its own when
//   its publication's visible_from arrives (AC-010.1), and the stored state flips to
//   `published` on the next operator read, without a job.

const statements = [
  'ALTER TABLE news_items DROP CONSTRAINT IF EXISTS news_items_state_check',
  'ALTER TABLE news_items ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz',
  `UPDATE news_items SET state = 'withdrawn', withdrawn_at = updated_at WHERE state = 'archived'`,
  `ALTER TABLE news_items ADD CONSTRAINT news_items_state_check
     CHECK (state IN ('draft', 'scheduled', 'published', 'withdrawn'))`,
  'DROP POLICY IF EXISTS news_items_public ON news_items',
  `CREATE POLICY news_items_public ON news_items FOR SELECT TO app_public
     USING (state IN ('published', 'scheduled'))`,
];

const undo = [
  'DROP POLICY IF EXISTS news_items_public ON news_items',
  `CREATE POLICY news_items_public ON news_items FOR SELECT TO app_public USING (state = 'published')`,
  'ALTER TABLE news_items DROP CONSTRAINT IF EXISTS news_items_state_check',
  // Leave no news state the old check does not know before restoring it. Every `withdrawn`
  // row was `archived` before this migration (its only writer was the withdraw action).
  `UPDATE news_items SET state = 'published' WHERE state = 'scheduled'`,
  `UPDATE news_items SET state = 'archived' WHERE state = 'withdrawn'`,
  `ALTER TABLE news_items ADD CONSTRAINT news_items_state_check
     CHECK (state IN ('draft', 'published', 'archived'))`,
  'ALTER TABLE news_items DROP COLUMN IF EXISTS withdrawn_at',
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
