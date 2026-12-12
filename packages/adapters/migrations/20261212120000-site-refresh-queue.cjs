// Signed site refresh before the publish confirmation (002/FR-024, 003/FR-029; 005/T-026).
//
// - A publish that the public site does not confirm within 10 seconds stays published and its
//   refresh waits here, one pending row per scope, until a retry succeeds (AC-024.1).
// - app_operator inserts the row during the publish request and reads the queue for the
//   backoffice screen; app_job is the retry sweep, which only closes or re-arms pending rows.

const statements = [
  `CREATE TABLE site_refresh_queue (
     id uuid PRIMARY KEY,
     scope text NOT NULL CHECK (scope ~ '^[a-z0-9:_-]{1,80}$'),
     status text NOT NULL CHECK (status IN ('pending', 'succeeded')),
     attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
     last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 500),
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     succeeded_at timestamptz
   )`,
  // At most one pending refresh per scope: a new failure re-arms the same row.
  `CREATE UNIQUE INDEX site_refresh_queue_one_pending
     ON site_refresh_queue (scope) WHERE status = 'pending'`,
  'CREATE INDEX site_refresh_queue_recent ON site_refresh_queue (updated_at DESC)',
  'GRANT SELECT, INSERT, UPDATE ON site_refresh_queue TO app_operator',
  'GRANT SELECT, UPDATE ON site_refresh_queue TO app_job',
];

const undo = [
  'DROP TABLE site_refresh_queue',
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
