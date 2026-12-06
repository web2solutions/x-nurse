// T-105 (XNU-81, 001/FR-003, NFR-003, decision 0009): the group holds its name, time zone, and
// confirmation mode. The time zone is seeded from the account that owns each existing group, so
// the schedule keeps the same local day after the move. app_auth reads the group to build the
// caller's context and writes it at sign-up; app_customer reads and updates it under the group
// row-level security policy of 20261129120000-unit-of-work.
// A dose remembers whether assume mode closed it (auto_closed_at, set once), so an undone dose
// never closes again, and which path took it (origin).

const statements = [
  `ALTER TABLE groups
     ADD COLUMN name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 80),
     ADD COLUMN time_zone text NOT NULL DEFAULT 'UTC' CHECK (char_length(time_zone) BETWEEN 1 AND 64),
     ADD COLUMN confirmation_mode text NOT NULL DEFAULT 'manual'
       CHECK (confirmation_mode IN ('manual', 'assume'))`,
  `UPDATE groups g SET time_zone = a.time_zone
     FROM (SELECT DISTINCT ON (group_id) group_id, time_zone FROM accounts ORDER BY group_id, id) a
     WHERE a.group_id = g.id AND a.time_zone IS NOT NULL`,
  `ALTER TABLE scheduled_doses
     ADD COLUMN origin text CHECK (origin IN ('manual', 'automatic')),
     ADD COLUMN auto_closed_at timestamptz`,
];

const undo = [
  'ALTER TABLE scheduled_doses DROP COLUMN auto_closed_at, DROP COLUMN origin',
  'ALTER TABLE groups DROP COLUMN confirmation_mode, DROP COLUMN time_zone, DROP COLUMN name',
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
