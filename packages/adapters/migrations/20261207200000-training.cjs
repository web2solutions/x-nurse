// Weight training on Postgres (007/T-101, plan section 4): the shared program catalog and
// exercise library, the member routines, sessions and sets, preferences, the follow-only feed,
// body weight, the launch switch, and the scheduled-run log.
//
// Member tables carry account_id with row-level security on current_setting('app.account_id'),
// forced so not even the table owner bypasses it. The session_post read policy widens to an
// accepted, unblocked follow; training_sessions widens to a group member when the member turned
// the owner share on (007/FR-011). The catalog is readable by app_customer and app_public and
// writable only by app_operator. app_operator never selects a member session (AC-013.3): the
// draft sweep runs deletes whose policy matches only stale drafts.
//
// weight_records is the spec 001 weight row keyed by account and local day; the members/weight
// slice (XNU-81) reuses this table when it lands.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";
const groupScope = "NULLIF(current_setting('app.group_id', true), '')::uuid";

const setKinds = "('work', 'warm-up', 'drop', 'failure')";

const followStatuses = "('pending', 'accepted', 'rejected', 'revoked', 'withdrawn')";

const postVisible = `EXISTS (
  SELECT 1 FROM follows f
  WHERE f.author_id = {ref}.author_id
    AND f.follower_id = ${accountScope}
    AND f.status = 'accepted'
    AND f.blocked_at IS NULL
)`;

const memberTables = [
  'routines',
  'training_sessions',
  'training_preferences',
  'weight_records',
];

const statements = [
  // The shared catalog (007/FR-001, FR-010).
  `CREATE TABLE programs (
     id uuid PRIMARY KEY,
     title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
     source_key text NOT NULL,
     external_id text NOT NULL,
     retired_at timestamptz,
     operator_edited_at timestamptz,
     confirmed_fields text[] NOT NULL DEFAULT '{}',
     created_at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (source_key, external_id)
   )`,
  `CREATE TABLE program_days (
     id uuid PRIMARY KEY,
     program_id uuid NOT NULL REFERENCES programs (id) ON DELETE CASCADE,
     position integer NOT NULL,
     label text NOT NULL CHECK (length(label) BETWEEN 1 AND 120)
   )`,
  'CREATE INDEX program_days_program ON program_days (program_id)',
  `CREATE TABLE program_exercises (
     id uuid PRIMARY KEY,
     day_id uuid NOT NULL REFERENCES program_days (id) ON DELETE CASCADE,
     position integer NOT NULL,
     exercise_name text NOT NULL CHECK (length(exercise_name) BETWEEN 1 AND 120),
     set_count integer NOT NULL CHECK (set_count >= 1),
     rep_low integer NOT NULL CHECK (rep_low >= 1),
     rep_high integer NOT NULL CHECK (rep_high >= rep_low),
     rest_seconds integer CHECK (rest_seconds >= 0)
   )`,
  'CREATE INDEX program_exercises_day ON program_exercises (day_id)',
  `CREATE TABLE library_exercises (
     id uuid PRIMARY KEY,
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
     normalized_name text NOT NULL UNIQUE,
     primary_muscle text,
     muscle_confirmed boolean NOT NULL DEFAULT false,
     conflicting_muscle text,
     equipment text,
     retired_at timestamptz
   )`,

  // The member routines (007/FR-002).
  `CREATE TABLE routines (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX routines_account ON routines (account_id)',
  `CREATE TABLE routine_days (
     id uuid PRIMARY KEY,
     routine_id uuid NOT NULL REFERENCES routines (id) ON DELETE CASCADE,
     position integer NOT NULL,
     label text NOT NULL CHECK (length(label) BETWEEN 1 AND 120)
   )`,
  'CREATE INDEX routine_days_routine ON routine_days (routine_id)',
  `CREATE TABLE routine_exercises (
     id uuid PRIMARY KEY,
     day_id uuid NOT NULL REFERENCES routine_days (id) ON DELETE CASCADE,
     position integer NOT NULL,
     exercise_name text NOT NULL CHECK (length(exercise_name) BETWEEN 1 AND 120),
     set_count integer NOT NULL CHECK (set_count >= 1),
     rep_low integer NOT NULL CHECK (rep_low >= 1),
     rep_high integer NOT NULL CHECK (rep_high >= rep_low),
     rest_seconds integer CHECK (rest_seconds >= 0),
     target_load_kg numeric(6,3) CHECK (target_load_kg >= 0 AND target_load_kg <= 1000)
   )`,
  'CREATE INDEX routine_exercises_day ON routine_exercises (day_id)',

  // Sessions and sets (007/FR-003, FR-012).
  `CREATE TABLE training_sessions (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'completed')),
     local_day date NOT NULL,
     routine_id uuid,
     routine_day_id uuid,
     routine_title text,
     updated_at timestamptz NOT NULL DEFAULT now(),
     completed_at timestamptz
   )`,
  'CREATE INDEX training_sessions_account ON training_sessions (account_id, local_day)',
  `CREATE TABLE training_sets (
     id uuid PRIMARY KEY,
     session_id uuid NOT NULL REFERENCES training_sessions (id) ON DELETE CASCADE,
     position integer NOT NULL,
     exercise_name text NOT NULL CHECK (length(exercise_name) BETWEEN 1 AND 120),
     primary_muscle text,
     load_kg numeric(6,3) NOT NULL CHECK (load_kg >= 0 AND load_kg <= 1000),
     reps integer NOT NULL CHECK (reps >= 0 AND reps <= 100),
     kind text NOT NULL CHECK (kind IN ${setKinds}),
     rpe integer CHECK (rpe BETWEEN 1 AND 10),
     superset_group text,
     rest_seconds integer CHECK (rest_seconds >= 0 AND rest_seconds <= 86400),
     plates jsonb
   )`,
  'CREATE INDEX training_sets_session ON training_sets (session_id)',

  // Preferences, body weight, and the owner share flag (007/FR-006, FR-007, FR-011).
  `CREATE TABLE training_preferences (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     bar_kg numeric(6,3) NOT NULL DEFAULT 10,
     load_step_kg numeric(6,3) NOT NULL DEFAULT 2.5,
     share_with_owner boolean NOT NULL DEFAULT false,
     follow_code text
   )`,
  `CREATE TABLE weight_records (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     weight_kg numeric(5,2) NOT NULL CHECK (weight_kg > 0 AND weight_kg <= 700),
     updated_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (account_id, local_day)
   )`,

  // The follow-only feed (007/FR-008).
  `CREATE TABLE follows (
     id uuid PRIMARY KEY,
     author_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     follower_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     status text NOT NULL CHECK (status IN ${followStatuses}),
     blocked_at timestamptz,
     created_at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (author_id, follower_id),
     CHECK (author_id <> follower_id)
   )`,
  'CREATE INDEX follows_author ON follows (author_id)',
  'CREATE INDEX follows_follower ON follows (follower_id)',
  `CREATE TABLE session_posts (
     id uuid PRIMARY KEY,
     author_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     session_id uuid NOT NULL,
     local_day date NOT NULL,
     routine_title text,
     lines jsonb NOT NULL,
     published_at timestamptz NOT NULL DEFAULT now(),
     withdrawn_at timestamptz
   )`,
  'CREATE INDEX session_posts_author ON session_posts (author_id)',
  `CREATE TABLE session_comments (
     id uuid PRIMARY KEY,
     post_id uuid NOT NULL REFERENCES session_posts (id) ON DELETE CASCADE,
     author_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     body text NOT NULL CHECK (length(body) BETWEEN 1 AND 280),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX session_comments_post ON session_comments (post_id)',
  `CREATE TABLE session_reactions (
     id uuid PRIMARY KEY,
     post_id uuid NOT NULL REFERENCES session_posts (id) ON DELETE CASCADE,
     member_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     kind text NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
     created_at timestamptz NOT NULL DEFAULT now(),
     UNIQUE (post_id, member_id)
   )`,
  'CREATE INDEX session_reactions_post ON session_reactions (post_id)',

  // The launch switch and the scheduled-run log (007/FR-009, plan section 4).
  `CREATE TABLE product_launch (
     id boolean PRIMARY KEY DEFAULT true CHECK (id),
     launched boolean NOT NULL DEFAULT false,
     changed_at timestamptz NOT NULL DEFAULT now()
   )`,
  'INSERT INTO product_launch (launched) VALUES (false)',
  `CREATE TABLE scheduled_runs (
     id uuid PRIMARY KEY,
     job text NOT NULL,
     started_at timestamptz NOT NULL,
     finished_at timestamptz NOT NULL,
     affected integer NOT NULL DEFAULT 0
   )`,

  // The follow code is the shared secret that finds the author (007/FR-008): the lookup reads
  // across accounts, so it runs as the function owner, and only app_customer may call it.
  `CREATE FUNCTION member_by_follow_code(code text) RETURNS uuid
     LANGUAGE sql STABLE SECURITY DEFINER
     SET search_path = public
     AS $$
       SELECT account_id FROM training_preferences WHERE follow_code = code LIMIT 1
     $$`,
  'REVOKE ALL ON FUNCTION member_by_follow_code(text) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION member_by_follow_code(text) TO app_customer',

  // Grants.
  'GRANT SELECT ON programs, program_days, program_exercises, library_exercises TO app_customer',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON programs, program_days, program_exercises, library_exercises TO app_operator',
  'GRANT SELECT ON programs, program_days, program_exercises, library_exercises, product_launch TO app_public',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON routines, routine_days, routine_exercises, training_sessions, training_sets, training_preferences, weight_records, follows, session_posts, session_comments, session_reactions TO app_customer',
  'GRANT SELECT, UPDATE ON product_launch TO app_customer',
  'GRANT SELECT, INSERT, UPDATE ON product_launch TO app_operator',
  'GRANT INSERT ON scheduled_runs TO app_customer',
  'GRANT SELECT, INSERT ON scheduled_runs TO app_operator',
  'GRANT SELECT, DELETE ON training_sessions TO app_job',
  'GRANT INSERT ON scheduled_runs TO app_job',

  // Row-level security: the catalog and the switch.
  'ALTER TABLE programs ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE program_days ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE program_exercises ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE library_exercises ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE product_launch ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE scheduled_runs ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY programs_operator ON programs TO app_operator USING (true) WITH CHECK (true)',
  'CREATE POLICY programs_customer ON programs FOR SELECT TO app_customer USING (retired_at IS NULL)',
  'CREATE POLICY programs_public ON programs FOR SELECT TO app_public USING (retired_at IS NULL)',
  `CREATE POLICY program_days_operator ON program_days TO app_operator USING (true) WITH CHECK (true)`,
  `CREATE POLICY program_days_read ON program_days FOR SELECT TO app_customer, app_public
     USING (EXISTS (SELECT 1 FROM programs p WHERE p.id = program_id AND p.retired_at IS NULL))`,
  `CREATE POLICY program_exercises_operator ON program_exercises TO app_operator USING (true) WITH CHECK (true)`,
  `CREATE POLICY program_exercises_read ON program_exercises FOR SELECT TO app_customer, app_public
     USING (EXISTS (
       SELECT 1 FROM program_days d JOIN programs p ON p.id = d.program_id
       WHERE d.id = day_id AND p.retired_at IS NULL
     ))`,
  'CREATE POLICY library_operator ON library_exercises TO app_operator USING (true) WITH CHECK (true)',
  'CREATE POLICY library_customer ON library_exercises FOR SELECT TO app_customer USING (retired_at IS NULL)',
  'CREATE POLICY library_public ON library_exercises FOR SELECT TO app_public USING (retired_at IS NULL)',
  'CREATE POLICY launch_operator ON product_launch TO app_operator USING (true) WITH CHECK (true)',
  'CREATE POLICY launch_read ON product_launch FOR SELECT TO app_customer, app_public USING (true)',
  'CREATE POLICY scheduled_runs_operator ON scheduled_runs TO app_operator USING (true) WITH CHECK (true)',
  'CREATE POLICY scheduled_runs_customer ON scheduled_runs FOR INSERT TO app_customer WITH CHECK (true)',
  'CREATE POLICY scheduled_runs_job ON scheduled_runs TO app_job USING (true) WITH CHECK (true)',

  // Row-level security: member rows by account.
  ...memberTables.flatMap((table) => [
    `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
    `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
    `CREATE POLICY ${table}_account ON ${table} TO app_customer
       USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  ]),
  'ALTER TABLE routine_days ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE routine_days FORCE ROW LEVEL SECURITY',
  `CREATE POLICY routine_days_account ON routine_days TO app_customer
     USING (EXISTS (SELECT 1 FROM routines r WHERE r.id = routine_id AND r.account_id = ${accountScope}))
     WITH CHECK (EXISTS (SELECT 1 FROM routines r WHERE r.id = routine_id AND r.account_id = ${accountScope}))`,
  'ALTER TABLE routine_exercises ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE routine_exercises FORCE ROW LEVEL SECURITY',
  `CREATE POLICY routine_exercises_account ON routine_exercises TO app_customer
     USING (EXISTS (
       SELECT 1 FROM routine_days d JOIN routines r ON r.id = d.routine_id
       WHERE d.id = day_id AND r.account_id = ${accountScope}
     ))
     WITH CHECK (EXISTS (
       SELECT 1 FROM routine_days d JOIN routines r ON r.id = d.routine_id
       WHERE d.id = day_id AND r.account_id = ${accountScope}
     ))`,
  'ALTER TABLE training_sets ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE training_sets FORCE ROW LEVEL SECURITY',
  `CREATE POLICY training_sets_account ON training_sets TO app_customer
     USING (EXISTS (
       SELECT 1 FROM training_sessions s
       WHERE s.id = session_id AND s.account_id = ${accountScope}
     ))
     WITH CHECK (EXISTS (
       SELECT 1 FROM training_sessions s
       WHERE s.id = session_id AND s.account_id = ${accountScope}
     ))`,

  // The owner share path (007/FR-011): a group member reads the sessions only while the
  // member's share flag is on; the route still proves the caller owns the group.
  `CREATE POLICY training_sessions_shared ON training_sessions FOR SELECT TO app_customer
     USING (EXISTS (
       SELECT 1 FROM training_preferences tp
       JOIN accounts a ON a.id = tp.account_id
       WHERE tp.account_id = training_sessions.account_id
         AND tp.share_with_owner
         AND a.group_id = ${groupScope}
     ))`,

  // The draft sweep (plan section 4): the app_job role sees and deletes stale drafts only;
  // app_operator has no privilege on member sessions at all (AC-013.3).
  `CREATE POLICY training_sessions_job_read ON training_sessions FOR SELECT TO app_job
     USING (status = 'draft' AND updated_at < now() - interval '24 hours')`,
  `CREATE POLICY training_sessions_job ON training_sessions FOR DELETE TO app_job
     USING (status = 'draft' AND updated_at < now() - interval '24 hours')`,

  // The feed (007/FR-008): author and follower see the pair; a post is visible to its author
  // and to an accepted, unblocked follower; comments and reactions follow the post.
  'ALTER TABLE follows ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE follows FORCE ROW LEVEL SECURITY',
  `CREATE POLICY follows_pair ON follows TO app_customer
     USING (author_id = ${accountScope} OR follower_id = ${accountScope})
     WITH CHECK (author_id = ${accountScope} OR follower_id = ${accountScope})`,
  'ALTER TABLE session_posts ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE session_posts FORCE ROW LEVEL SECURITY',
  `CREATE POLICY session_posts_read ON session_posts TO app_customer
     USING (author_id = ${accountScope} OR ${postVisible.replace('{ref}', 'session_posts')})
     WITH CHECK (author_id = ${accountScope})`,
  'ALTER TABLE session_comments ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE session_comments FORCE ROW LEVEL SECURITY',
  `CREATE POLICY session_comments_read ON session_comments TO app_customer
     USING (
       author_id = ${accountScope}
       OR EXISTS (
         SELECT 1 FROM session_posts p
         WHERE p.id = post_id AND (p.author_id = ${accountScope} OR ${postVisible.replace('{ref}', 'p')})
       )
     )
     WITH CHECK (
       author_id = ${accountScope}
       AND EXISTS (
         SELECT 1 FROM session_posts p
         WHERE p.id = post_id AND (p.author_id = ${accountScope} OR ${postVisible.replace('{ref}', 'p')})
       )
     )`,
  'ALTER TABLE session_reactions ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE session_reactions FORCE ROW LEVEL SECURITY',
  `CREATE POLICY session_reactions_read ON session_reactions TO app_customer
     USING (
       member_id = ${accountScope}
       OR EXISTS (
         SELECT 1 FROM session_posts p
         WHERE p.id = post_id AND (p.author_id = ${accountScope} OR ${postVisible.replace('{ref}', 'p')})
       )
     )
     WITH CHECK (
       member_id = ${accountScope}
       AND EXISTS (
         SELECT 1 FROM session_posts p
         WHERE p.id = post_id AND (p.author_id = ${accountScope} OR ${postVisible.replace('{ref}', 'p')})
       )
     )`,
];

const dropOrder = [
  'session_reactions',
  'session_comments',
  'session_posts',
  'follows',
  'training_sets',
  'training_sessions',
  'weight_records',
  'training_preferences',
  'routine_exercises',
  'routine_days',
  'routines',
  'scheduled_runs',
  'product_launch',
  'library_exercises',
  'program_exercises',
  'program_days',
  'programs',
];

// Roles are cluster-wide, not per-database: a second database on the same server (the
// isolated e2e databases of XNU-135) already has them. Create only when missing.
async function roleExists(context, role) {
  const [rows] = await context.sequelize.query(
    'SELECT 1 FROM pg_roles WHERE rolname = :role',
    { replacements: { role } },
  );
  return rows.length > 0;
}

module.exports = {
  async up({ context }) {
    if (!(await roleExists(context, 'app_job'))) {
      await context.sequelize.query(
        'CREATE ROLE app_job NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS',
      );
    }
    await context.sequelize.query('GRANT app_job TO app_api WITH INHERIT FALSE');
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await dropOrder.reduce(async (previous, table) => {
      await previous;
      await context.sequelize.query(`DROP TABLE ${table}`);
    }, Promise.resolve());
    await context.sequelize.query('REVOKE app_job FROM app_api');
    await context.sequelize.query('DROP ROLE app_job');
    await context.sequelize.query('DROP FUNCTION member_by_follow_code(text)');
  },
};
