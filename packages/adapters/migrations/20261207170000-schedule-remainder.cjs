// Remainder of S3 schedule (001/T-110, T-112): the group's time zone, the member on a cycle,
// a note on a dose, and the batch that a retroactive confirmation points at.
// New columns are nullable, so the rows the unit of work writes stay valid.

const statements = [
  'ALTER TABLE groups ADD COLUMN IF NOT EXISTS time_zone text',
  `UPDATE groups AS g SET time_zone = a.time_zone
     FROM accounts AS a
    WHERE a.group_id = g.id AND g.time_zone IS NULL`,

  'ALTER TABLE protocols ADD COLUMN member_id uuid',

  `ALTER TABLE scheduled_doses
     ADD COLUMN note text CHECK (note IS NULL OR char_length(note) <= 280),
     ADD COLUMN batch_id uuid`,
  'ALTER TABLE usage_logs ADD COLUMN batch_id uuid',
];

const undo = [
  'ALTER TABLE usage_logs DROP COLUMN batch_id',
  'ALTER TABLE scheduled_doses DROP COLUMN batch_id, DROP COLUMN note',
  'ALTER TABLE protocols DROP COLUMN member_id',
  'ALTER TABLE groups DROP COLUMN time_zone',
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
