// Routine windows (001/FR-038, decision 0019 item 20): a window has a name, a start, an end,
// and an order. Group windows (member_id null) are the default for every member; a member's own
// windows replace the group's for that member. A protocol may point at one window, and each
// planned dose keeps the window it belongs to, so assume mode closes it at the window end
// instead of the end of the local day (the decision 0010 default stays for doses without one).
// Times are 'HH:MM' text, the end is exclusive, and '24:00' is allowed only as the end, so the
// initial three windows cover the whole day without crossing midnight.

const initial = [
  { name: 'Manhã', starts: '00:00', ends: '12:00', position: 0 },
  { name: 'Tarde', starts: '12:00', ends: '18:00', position: 1 },
  { name: 'Noite', starts: '18:00', ends: '24:00', position: 2 },
];

const seed = initial.map(({ name, starts, ends, position }) => `
  INSERT INTO routine_windows (group_id, member_id, name, starts_at, ends_at, position)
  SELECT id, NULL, '${name}', '${starts}', '${ends}', ${position} FROM groups
  WHERE NOT EXISTS (SELECT 1 FROM routine_windows w WHERE w.group_id = groups.id)`);

const statements = [
  `CREATE TABLE routine_windows (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
     member_id uuid REFERENCES members (id) ON DELETE CASCADE,
     name text NOT NULL,
     starts_at text NOT NULL,
     ends_at text NOT NULL,
     position integer NOT NULL,
     CONSTRAINT routine_windows_times_check
       CHECK (starts_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         AND ends_at ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
         AND starts_at < ends_at)
   )`,
  'CREATE INDEX routine_windows_group ON routine_windows (group_id, member_id, position)',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON routine_windows TO app_customer',
  // app_auth seeds the three initial windows of a new group at sign-up; it sets no app.group_id,
  // so its policy is an open insert check like the ones of accounts and groups (007).
  'GRANT INSERT ON routine_windows TO app_auth',
  'CREATE POLICY routine_windows_auth ON routine_windows FOR INSERT TO app_auth WITH CHECK (true)',
  'ALTER TABLE routine_windows ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE routine_windows FORCE ROW LEVEL SECURITY',
  `CREATE POLICY routine_windows_group ON routine_windows TO app_customer
     USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
     WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)`,
  ...seed,
  `ALTER TABLE protocols
     ADD COLUMN window_id uuid REFERENCES routine_windows (id) ON DELETE SET NULL`,
  `ALTER TABLE scheduled_doses
     ADD COLUMN window_id uuid REFERENCES routine_windows (id) ON DELETE SET NULL`,
];

const undo = [
  'REVOKE INSERT ON routine_windows FROM app_auth',
  'ALTER TABLE scheduled_doses DROP COLUMN window_id',
  'ALTER TABLE protocols DROP COLUMN window_id',
  'DROP TABLE IF EXISTS routine_windows',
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
