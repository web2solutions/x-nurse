// Sealed lab result proposals (001/FR-040, 001 §8 Lab result proposal, decision 0019 item 19;
// XNU-176).
//
// - lab_results gains the `origin` of 001 §8: typed, or confirmed from an automatic proposal.
// - lab_result_proposals holds the automatic reading — produced on our own backend, never sent
//   to an outside model (002/FR-014) — sealed like other health data, for at most 5 days. It
//   is not a result and nothing counts it as customer data until the person confirms it.
// - app_customer keeps the group row-level policy; app_job may read and delete only expired
//   rows and their files (the expiry sweep); app_operator gets no privilege at all, so an
//   operator reaches health data only through a reveal (decision 0019 item 10). Local
//   databases may drift, so every drop is IF EXISTS and every creation IF NOT EXISTS.

const groupPolicy = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
  `DROP POLICY IF EXISTS ${table}_group ON ${table}`,
  `CREATE POLICY ${table}_group ON ${table}
     USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
     WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)`,
];

const statements = [
  `ALTER TABLE lab_results
     ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'typed'`,
  'ALTER TABLE lab_results DROP CONSTRAINT IF EXISTS lab_results_origin_check',
  `ALTER TABLE lab_results ADD CONSTRAINT lab_results_origin_check
     CHECK (origin IN ('typed', 'proposal'))`,

  `CREATE TABLE IF NOT EXISTS lab_result_proposals (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
     source text NOT NULL CHECK (source IN ('photo', 'pdf')),
     file_id uuid NOT NULL REFERENCES group_files (id) ON DELETE CASCADE,
     collected_on date,
     payload_sealed text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     expires_at timestamptz NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS lab_result_proposals_member
     ON lab_result_proposals (member_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS lab_result_proposals_expiry
     ON lab_result_proposals (expires_at)`,
  ...groupPolicy('lab_result_proposals'),

  // The expiry sweep (002/FR-022): app_job deletes only expired proposals and the files of
  // those proposals; a live proposal and its file stay out of its reach.
  'GRANT SELECT, DELETE ON lab_result_proposals TO app_job',
  'DROP POLICY IF EXISTS lab_result_proposals_job_read ON lab_result_proposals',
  `CREATE POLICY lab_result_proposals_job_read ON lab_result_proposals FOR SELECT TO app_job
     USING (expires_at <= now())`,
  'DROP POLICY IF EXISTS lab_result_proposals_job_delete ON lab_result_proposals',
  `CREATE POLICY lab_result_proposals_job_delete ON lab_result_proposals FOR DELETE TO app_job
     USING (expires_at <= now())`,
  'GRANT SELECT, DELETE ON group_files TO app_job',
  'DROP POLICY IF EXISTS group_files_job_read ON group_files',
  `CREATE POLICY group_files_job_read ON group_files FOR SELECT TO app_job
     USING (id IN (SELECT file_id FROM lab_result_proposals WHERE expires_at <= now()))`,
  'DROP POLICY IF EXISTS group_files_job_delete ON group_files',
  `CREATE POLICY group_files_job_delete ON group_files FOR DELETE TO app_job
     USING (id IN (SELECT file_id FROM lab_result_proposals WHERE expires_at <= now()))`,
];

const drops = [
  'DROP POLICY IF EXISTS group_files_job_delete ON group_files',
  'DROP POLICY IF EXISTS group_files_job_read ON group_files',
  'DROP POLICY IF EXISTS lab_result_proposals_job_delete ON lab_result_proposals',
  'DROP POLICY IF EXISTS lab_result_proposals_job_read ON lab_result_proposals',
  'DROP TABLE IF EXISTS lab_result_proposals',
  'ALTER TABLE lab_results DROP CONSTRAINT IF EXISTS lab_results_origin_check',
  'ALTER TABLE lab_results DROP COLUMN IF EXISTS origin',
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await drops.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },
};
