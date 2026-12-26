// A withdrawn news version does not return to the public (XNU-323; 003/AC-010.2). The public
// policy reads `scheduled` entries, so scheduling version 2 of a withdrawn entry exposed
// version 1 again. The entry now keeps the last version an operator withdrew, and the public
// read ignores versions up to it. Publications stay immutable history.
//
// Before this migration, scheduling an entry again cleared its withdrawal moment. The audit trail
// still has it: the operator gate stores one append-only row for each allowed withdrawal, with its
// time. Every version published up to the last withdrawal stays private.
//
// When the trail does not have every publish of an entry, it cannot say whether an earlier version
// is legitimately public. That version is held private, and the log names the entry for an
// operator to review. Publishing the entry again releases it.

const statements = [
  'ALTER TABLE news_items ADD COLUMN withdrawn_version integer NOT NULL DEFAULT 0 CHECK (withdrawn_version >= 0)',
  `UPDATE news_items n SET withdrawn_version = (
     SELECT COALESCE(max(p.version), 0) FROM publications p
      WHERE p.kind = 'news' AND p.entry_id = n.id)
    WHERE n.state = 'withdrawn'`,
  `UPDATE news_items n SET withdrawn_version = (
     SELECT COALESCE(max(p.version), 0) FROM publications p
      WHERE p.kind = 'news' AND p.entry_id = n.id AND p.published_at <= gone.at)
     FROM (SELECT target, max(occurred_at) AS at FROM audit_events
            WHERE result = 'allowed' AND target LIKE 'news:%:withdraw' GROUP BY target) gone
    WHERE n.state <> 'withdrawn' AND gone.target = 'news:' || n.id || ':withdraw'`,
  `DO $$
   DECLARE held text;
   BEGIN
     WITH pending AS (
       SELECT p.entry_id, max(p.version) AS version, count(*) AS versions
         FROM publications p WHERE p.kind = 'news' GROUP BY p.entry_id
     ), changed AS (
       UPDATE news_items n SET withdrawn_version = pending.version - 1
         FROM pending
        WHERE pending.entry_id = n.id AND pending.version > 1
          AND n.state <> 'withdrawn' AND n.withdrawn_version = 0
          AND EXISTS (
            SELECT 1 FROM publications later
             WHERE later.kind = 'news' AND later.entry_id = n.id
               AND later.version = pending.version AND later.visible_from > now())
          AND pending.versions > (
            SELECT count(*) FROM audit_events a
             WHERE a.result = 'allowed' AND a.target = 'news:' || n.id || ':publish')
       RETURNING n.id
     )
     SELECT string_agg(id::text, ', ' ORDER BY id) INTO held FROM changed;
     IF held IS NOT NULL THEN
       RAISE WARNING 'News held private until an operator reviews it: %', held;
     END IF;
   END $$`,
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
