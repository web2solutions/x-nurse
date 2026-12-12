// Scheduled work status and the exchange rate (003/FR-019, FR-020, FR-021; decision 0019 items
// 7 and 11).
//
// - scheduled_runs gains its stored status (running, succeeded, partial, failed), the failed
//   item count, a short error, and the operator who asked for a re-run. A run with no end for
//   more than an hour reads as failed (applied when it is read, so no job has to fix it).
// - exchange_rates keeps one rate per hour and source. A manual rate needs a reason and wins over
//   the automatic rate of the same hour. Who recorded it is in the audit record.
// - app_operator reads both; it inserts manual rates. app_job keeps writing runs and closes
//   the run it opened.

const statements = [
  'ALTER TABLE scheduled_runs ALTER COLUMN finished_at DROP NOT NULL',
  `ALTER TABLE scheduled_runs
     ADD COLUMN status text NOT NULL DEFAULT 'succeeded'
       CHECK (status IN ('running', 'succeeded', 'partial', 'failed')),
     ADD COLUMN failures integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
     ADD COLUMN error text CHECK (error IS NULL OR char_length(error) <= 500),
     ADD COLUMN triggered_by uuid REFERENCES operators (id) ON DELETE SET NULL`,
  `ALTER TABLE scheduled_runs ADD CONSTRAINT scheduled_runs_finished
     CHECK (status = 'running' OR finished_at IS NOT NULL)`,
  'CREATE INDEX scheduled_runs_recent ON scheduled_runs (job, started_at DESC)',
  'GRANT SELECT ON scheduled_runs TO app_operator',
  // A run is opened, then closed with its result by the same job role.
  `GRANT SELECT (id), UPDATE (finished_at, status, affected, failures, error)
     ON scheduled_runs TO app_job`,
  `CREATE TABLE exchange_rates (
     effective_hour timestamptz NOT NULL CHECK (date_trunc('hour', effective_hour) = effective_hour),
     source text NOT NULL CHECK (source IN ('automatic', 'manual')),
     base text NOT NULL DEFAULT 'USD' CHECK (base = 'USD'),
     quote text NOT NULL DEFAULT 'BRL' CHECK (quote = 'BRL'),
     rate numeric(12, 6) NOT NULL CHECK (rate > 0 AND rate < 1000),
     reason text,
     recorded_at timestamptz NOT NULL,
     PRIMARY KEY (effective_hour, source),
     CHECK (source <> 'manual' OR char_length(btrim(coalesce(reason, ''))) BETWEEN 10 AND 500)
   )`,
  'GRANT SELECT ON exchange_rates TO app_operator, app_public, app_customer',
  'GRANT INSERT, UPDATE (rate, reason, recorded_at) ON exchange_rates TO app_operator',
  'GRANT SELECT, INSERT, UPDATE (rate, recorded_at) ON exchange_rates TO app_job',
];

const undo = [
  'DROP TABLE exchange_rates',
  'REVOKE SELECT (id), UPDATE (finished_at, affected) ON scheduled_runs FROM app_job',
  'DROP INDEX scheduled_runs_recent',
  'ALTER TABLE scheduled_runs DROP CONSTRAINT scheduled_runs_finished',
  `ALTER TABLE scheduled_runs DROP COLUMN triggered_by, DROP COLUMN error, DROP COLUMN failures,
     DROP COLUMN status`,
  "UPDATE scheduled_runs SET finished_at = started_at WHERE finished_at IS NULL",
  'ALTER TABLE scheduled_runs ALTER COLUMN finished_at SET NOT NULL',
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
