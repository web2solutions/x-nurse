// S3 part 2 (XNU-81, 001/FR-010, FR-011, FR-013, FR-018, FR-019): protocols and the dose schedule
// on Postgres, behind the group row-level security policies of 20261129120000-unit-of-work.
// New columns are nullable or defaulted, so the rows the unit of work writes stay valid.
// A partial unique index keeps one non-completed protocol per product in a group (FR-013), and
// another keeps one dose per protocol, day, and time, so regenerating the schedule never
// duplicates a dose (FR-018).

const statements = [
  `ALTER TABLE protocols
     ADD COLUMN product_id uuid REFERENCES products (id),
     ADD COLUMN item_id uuid REFERENCES inventory_items (id),
     ADD COLUMN name text,
     ADD COLUMN dose_mg numeric CHECK (dose_mg > 0),
     ADD COLUMN frequency text CHECK (frequency IN ('daily', 'weekly')),
     ADD COLUMN weekday integer CHECK (weekday BETWEEN 0 AND 6),
     ADD COLUMN first_time text CHECK (first_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
     ADD COLUMN second_time text CHECK (second_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
     ADD COLUMN state text NOT NULL DEFAULT 'active'
       CHECK (state IN ('draft', 'active', 'paused', 'completed')),
     ADD COLUMN started_on date,
     ADD COLUMN ended_on date,
     ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
     ADD CONSTRAINT protocols_weekly_day CHECK (frequency IS DISTINCT FROM 'weekly' OR weekday IS NOT NULL)`,
  `CREATE UNIQUE INDEX protocols_open_product ON protocols (group_id, product_id)
     WHERE state <> 'completed' AND product_id IS NOT NULL`,

  `ALTER TABLE scheduled_doses
     ADD COLUMN protocol_id uuid REFERENCES protocols (id) ON DELETE CASCADE,
     ADD COLUMN item_id uuid REFERENCES inventory_items (id),
     ADD COLUMN due_on date,
     ADD COLUMN due_time text,
     ADD COLUMN dose_mg numeric CHECK (dose_mg > 0),
     ADD COLUMN usage_log_id uuid,
     ADD COLUMN decided_at timestamptz`,
  `CREATE UNIQUE INDEX scheduled_doses_slot ON scheduled_doses (protocol_id, due_on, due_time)
     WHERE protocol_id IS NOT NULL`,
  'CREATE INDEX scheduled_doses_day ON scheduled_doses (group_id, due_on)',
];

const undo = [
  'DROP INDEX scheduled_doses_day',
  'DROP INDEX scheduled_doses_slot',
  `ALTER TABLE scheduled_doses
     DROP COLUMN decided_at, DROP COLUMN usage_log_id, DROP COLUMN dose_mg, DROP COLUMN due_time,
     DROP COLUMN due_on, DROP COLUMN item_id, DROP COLUMN protocol_id`,
  'DROP INDEX protocols_open_product',
  `ALTER TABLE protocols
     DROP CONSTRAINT protocols_weekly_day, DROP COLUMN created_at, DROP COLUMN ended_on,
     DROP COLUMN started_on, DROP COLUMN state, DROP COLUMN second_time, DROP COLUMN first_time,
     DROP COLUMN weekday, DROP COLUMN frequency, DROP COLUMN dose_mg, DROP COLUMN name,
     DROP COLUMN item_id, DROP COLUMN product_id`,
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
