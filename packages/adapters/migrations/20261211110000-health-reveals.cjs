// Health-data reveal (003/FR-012, AC-012.1; decision 0019 item 10). Support or a super admin
// opens one sealed health item of a member for a limited time after writing a justification.
//
// - health_reveals keeps who opened which item, why, when, and until when. It never holds the
//   content; the audit row points at the reveal, so the justification stays with the read.
// - backoffice_settings holds the reveal duration: 15 minutes by default, 5 to 60, set by a
//   super admin (the change is audited by the use case).
// - app_operator lists sealed items without content through two generated flags (has_health,
//   has_note); it never gets a grant on a sealed column.
// - app_reveal is the only role that reads a sealed column, and its policies return a row only
//   while the reveal named in app.reveal_id belongs to app.operator_id and app.at is before the
//   expiry. The key ring never reaches the database; the API opens the ciphertext itself.

const revealOpen = (kind, itemId, memberCheck) => `EXISTS (
  SELECT 1 FROM health_reveals r
   WHERE r.id = NULLIF(current_setting('app.reveal_id', true), '')::uuid
     AND r.operator_id = NULLIF(current_setting('app.operator_id', true), '')::uuid
     AND r.item_kind = '${kind}' AND r.item_id = ${itemId} AND ${memberCheck}
     AND r.revealed_at <= NULLIF(current_setting('app.at', true), '')::timestamptz
     AND NULLIF(current_setting('app.at', true), '')::timestamptz < r.expires_at)`;

async function roleExists(context, role) {
  const [rows] = await context.sequelize.query(
    'SELECT 1 FROM pg_roles WHERE rolname = :role',
    { replacements: { role } },
  );
  return rows.length > 0;
}

const statements = [
  `CREATE TABLE backoffice_settings (
     id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
     reveal_minutes integer NOT NULL DEFAULT 15 CHECK (reveal_minutes BETWEEN 5 AND 60),
     updated_at timestamptz NOT NULL DEFAULT now(),
     updated_by uuid REFERENCES operators (id)
   )`,
  'INSERT INTO backoffice_settings (id) VALUES (1)',
  `CREATE TABLE health_reveals (
     id uuid PRIMARY KEY,
     operator_id uuid NOT NULL REFERENCES operators (id),
     member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
     item_kind text NOT NULL
       CHECK (item_kind IN ('dose_note', 'health_profile', 'lab_result', 'measurement')),
     item_id uuid NOT NULL,
     justification text NOT NULL CHECK (char_length(justification) BETWEEN 10 AND 500),
     revealed_at timestamptz NOT NULL,
     expires_at timestamptz NOT NULL,
     CHECK (expires_at > revealed_at)
   )`,
  'CREATE INDEX health_reveals_operator ON health_reveals (operator_id, expires_at)',
  'CREATE INDEX health_reveals_member ON health_reveals (member_id)',
  'GRANT SELECT, INSERT ON health_reveals TO app_operator',
  'GRANT SELECT ON backoffice_settings TO app_operator',
  'GRANT UPDATE (reveal_minutes, updated_at, updated_by) ON backoffice_settings TO app_operator',
  'GRANT SELECT (id, group_id, name, role) ON members TO app_operator',
  'CREATE POLICY members_operator ON members FOR SELECT TO app_operator USING (true)',

  // The masked list: flags, never the sealed values.
  `ALTER TABLE profiles
     ADD COLUMN has_health boolean GENERATED ALWAYS AS (sealed IS NOT NULL) STORED`,
  `ALTER TABLE scheduled_doses
     ADD COLUMN has_note boolean GENERATED ALWAYS AS (note IS NOT NULL) STORED`,
  'GRANT SELECT (member_id, group_id, updated_at, has_health) ON profiles TO app_operator',
  'CREATE POLICY profiles_operator ON profiles FOR SELECT TO app_operator USING (true)',
  'GRANT SELECT (id, group_id, protocol_id, has_note) ON scheduled_doses TO app_operator',
  'GRANT SELECT (member_id) ON protocols TO app_operator',

  // The reveal read.
  'GRANT SELECT (member_id, sealed) ON profiles TO app_reveal',
  'GRANT SELECT (id, protocol_id, note) ON scheduled_doses TO app_reveal',
  'GRANT SELECT (id, member_id) ON protocols TO app_reveal',
  'GRANT SELECT ON health_reveals TO app_reveal',
  `CREATE POLICY profiles_reveal ON profiles FOR SELECT TO app_reveal
     USING (${revealOpen('health_profile', 'profiles.member_id', 'r.member_id = profiles.member_id')})`,
  `CREATE POLICY scheduled_doses_reveal ON scheduled_doses FOR SELECT TO app_reveal
     USING (${revealOpen('dose_note', 'scheduled_doses.id', 'true')})`,
  'CREATE POLICY protocols_reveal ON protocols FOR SELECT TO app_reveal USING (true)',
];

const undo = [
  'DROP POLICY protocols_reveal ON protocols',
  'DROP POLICY scheduled_doses_reveal ON scheduled_doses',
  'DROP POLICY profiles_reveal ON profiles',
  'REVOKE SELECT (id, member_id) ON protocols FROM app_reveal',
  'REVOKE SELECT (id, protocol_id, note) ON scheduled_doses FROM app_reveal',
  'REVOKE SELECT (member_id, sealed) ON profiles FROM app_reveal',
  'REVOKE SELECT (member_id) ON protocols FROM app_operator',
  'REVOKE SELECT (id, group_id, protocol_id, has_note) ON scheduled_doses FROM app_operator',
  'DROP POLICY profiles_operator ON profiles',
  'REVOKE SELECT (member_id, group_id, updated_at, has_health) ON profiles FROM app_operator',
  'ALTER TABLE scheduled_doses DROP COLUMN has_note',
  'ALTER TABLE profiles DROP COLUMN has_health',
  'DROP POLICY members_operator ON members',
  'REVOKE SELECT (id, group_id, name, role) ON members FROM app_operator',
  'DROP TABLE health_reveals',
  'DROP TABLE backoffice_settings',
];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    if (!(await roleExists(context, 'app_reveal'))) {
      await context.sequelize.query(
        'CREATE ROLE app_reveal NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS',
      );
    }
    await context.sequelize.query('GRANT app_reveal TO app_api WITH INHERIT FALSE');
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
    await context.sequelize.query('REVOKE app_reveal FROM app_api');
  },
};
