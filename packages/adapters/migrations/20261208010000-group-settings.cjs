// T-105 (XNU-81, 001/FR-003, NFR-003, decision 0010): the group holds its name, time zone, and
// confirmation mode. 20261207170000-schedule-remainder added groups.time_zone as nullable text and
// seeded it from the accounts; this migration fills any gap from the owning account, then 'UTC',
// and gives the column its final shape: NOT NULL, a default, and a length check. app_auth reads the group to build the
// caller's context and writes it at sign-up; app_customer reads and updates it under the group
// row-level security policy of 20261129120000-unit-of-work.
// A dose remembers whether assume mode closed it (auto_closed_at, set once), so an undone dose
// never closes again, and which path took it (origin).

const statements = [
  `ALTER TABLE groups
     ADD COLUMN name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 80),
     ADD COLUMN confirmation_mode text NOT NULL DEFAULT 'manual'
       CHECK (confirmation_mode IN ('manual', 'assume'))`,
  `UPDATE groups g SET time_zone = a.time_zone
     FROM (SELECT DISTINCT ON (group_id) group_id, time_zone FROM accounts ORDER BY group_id, id) a
     WHERE a.group_id = g.id AND (g.time_zone IS NULL OR g.time_zone = '')`,
  "UPDATE groups SET time_zone = 'UTC' WHERE time_zone IS NULL OR time_zone = ''",
  `ALTER TABLE groups
     ALTER COLUMN time_zone SET DEFAULT 'UTC',
     ALTER COLUMN time_zone SET NOT NULL,
     ADD CONSTRAINT groups_time_zone_length CHECK (char_length(time_zone) BETWEEN 1 AND 64)`,
  `ALTER TABLE scheduled_doses
     ADD COLUMN origin text CHECK (origin IN ('manual', 'automatic')),
     ADD COLUMN auto_closed_at timestamptz`,
];

const undo = [
  'ALTER TABLE scheduled_doses DROP COLUMN auto_closed_at, DROP COLUMN origin',
  `ALTER TABLE groups
     DROP CONSTRAINT groups_time_zone_length,
     ALTER COLUMN time_zone DROP NOT NULL,
     ALTER COLUMN time_zone DROP DEFAULT,
     DROP COLUMN confirmation_mode,
     DROP COLUMN name`,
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
