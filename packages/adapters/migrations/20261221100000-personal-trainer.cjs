// Spec 016 (XNU-206): the personal trainer.
//
// - The exercise catalog comes from packages/adapters/data/exercises.json, written for this
//   product (016/FR-001). It joins library_exercises: a row whose normalized name already
//   exists gains the catalog fields and keeps its id, so imported programs and history still
//   link. Its earlier muscle and equipment are kept in catalog_prior, so undo puts them back.
// - A routine made by the plan wizard records the answers that built it (016/FR-008).
// - Every routine is a plan with an origin, weekdays, and an archive mark; routine_activations
//   records when each was the active one (016/FR-020 to FR-022).

const { exercises } = require('../data/exercises.json');

const patterns = [
  'horizontal-push', 'vertical-push', 'horizontal-pull', 'vertical-pull', 'squat', 'hinge',
  'lunge', 'isolation', 'core', 'carry', 'conditioning', 'mobility',
];
const goals = [
  'hypertrophy', 'strength', 'fat-loss', 'health', 'endurance', 'athletic', 'mobility',
];
const list = (values) => `(${values.map((value) => `'${value}'`).join(', ')})`;

const rows = exercises.map((entry) => ({
  slug: entry.slug,
  name: entry.namePt,
  normalized_name: entry.namePt.trim().toLowerCase().replace(/-/gu, ' ').replace(/\s+/gu, ' '),
  name_en: entry.nameEn,
  family: entry.family,
  pattern: entry.pattern,
  primary_muscle: entry.primaryMuscle,
  secondary_muscles: entry.secondaryMuscles,
  equipment: entry.equipment,
  level: entry.level,
  movement: entry.movement,
  load_place: entry.load,
  steps: entry.steps,
  tips: entry.tips,
  mistakes: entry.mistakes,
  alternatives: entry.alternatives,
}));

const recordset = `json_to_recordset(CAST(:rows AS json)) AS r (
       slug text, name text, normalized_name text, name_en text, family text, pattern text,
       primary_muscle text, secondary_muscles text[], equipment text, level text, movement text,
       load_place text, steps text[], tips text[], mistakes text[], alternatives text[]
     )`;

const statements = [
  'ALTER TABLE library_exercises ADD COLUMN slug text UNIQUE',
  'ALTER TABLE library_exercises ADD COLUMN name_en text',
  'ALTER TABLE library_exercises ADD COLUMN family text',
  `ALTER TABLE library_exercises ADD COLUMN pattern text CHECK (pattern IN ${list(patterns)})`,
  "ALTER TABLE library_exercises ADD COLUMN secondary_muscles text[] NOT NULL DEFAULT '{}'",
  `ALTER TABLE library_exercises ADD COLUMN level text
     CHECK (level IN ('beginner', 'intermediate', 'advanced'))`,
  'ALTER TABLE library_exercises ADD COLUMN movement text',
  `ALTER TABLE library_exercises ADD COLUMN load_place text
     CHECK (load_place IN ('hands', 'back', 'front', 'hips', 'none'))`,
  "ALTER TABLE library_exercises ADD COLUMN steps text[] NOT NULL DEFAULT '{}'",
  "ALTER TABLE library_exercises ADD COLUMN tips text[] NOT NULL DEFAULT '{}'",
  "ALTER TABLE library_exercises ADD COLUMN mistakes text[] NOT NULL DEFAULT '{}'",
  "ALTER TABLE library_exercises ADD COLUMN alternatives text[] NOT NULL DEFAULT '{}'",
  // Null for a row the catalog created; the earlier values for a row it completed.
  'ALTER TABLE library_exercises ADD COLUMN catalog_prior jsonb',
  'ALTER TABLE library_exercises ADD COLUMN catalog_created boolean NOT NULL DEFAULT false',

  [`UPDATE library_exercises e SET
       slug = r.slug, name_en = r.name_en, family = r.family, pattern = r.pattern,
       secondary_muscles = r.secondary_muscles, level = r.level, movement = r.movement,
       load_place = r.load_place, steps = r.steps, tips = r.tips, mistakes = r.mistakes,
       alternatives = r.alternatives,
       catalog_prior = jsonb_build_object('primary_muscle', e.primary_muscle, 'equipment', e.equipment),
       primary_muscle = CASE WHEN e.muscle_confirmed THEN e.primary_muscle ELSE r.primary_muscle END,
       equipment = r.equipment
     FROM ${recordset}
     WHERE e.normalized_name = r.normalized_name`, { rows: JSON.stringify(rows) }],
  [`INSERT INTO library_exercises (id, name, normalized_name, primary_muscle, muscle_confirmed,
       equipment, slug, name_en, family, pattern, secondary_muscles, level, movement, load_place,
       steps, tips, mistakes, alternatives, catalog_created)
     SELECT gen_random_uuid(), r.name, r.normalized_name, r.primary_muscle, true, r.equipment,
       r.slug, r.name_en, r.family, r.pattern, r.secondary_muscles, r.level, r.movement,
       r.load_place, r.steps, r.tips, r.mistakes, r.alternatives, true
     FROM ${recordset}
     WHERE NOT EXISTS (
       SELECT 1 FROM library_exercises e WHERE e.normalized_name = r.normalized_name
     )`, { rows: JSON.stringify(rows) }],

  // The answers behind a plan (016/FR-005, FR-008).
  `ALTER TABLE routines ADD COLUMN goal text CHECK (goal IN ${list(goals)})`,
  'ALTER TABLE routines ADD COLUMN days_per_week integer CHECK (days_per_week BETWEEN 2 AND 6)',
  'ALTER TABLE routines ADD COLUMN session_minutes integer CHECK (session_minutes IN (30, 45, 60, 75))',
  `ALTER TABLE routines ADD COLUMN equipment_set text
     CHECK (equipment_set IN ('gym', 'dumbbells', 'home', 'bands'))`,
  `ALTER TABLE routines ADD COLUMN level text
     CHECK (level IN ('beginner', 'intermediate', 'advanced'))`,
  // Every routine is a plan (016/FR-020): built by the wizard, copied from a team program, or
  // the member's own. Its training weekdays (ISO, 1 = Monday) are chosen by tapping (FR-022);
  // null means the default for its number of days.
  `ALTER TABLE routines ADD COLUMN origin text NOT NULL DEFAULT 'own'
     CHECK (origin IN ('wizard', 'team', 'own'))`,
  `ALTER TABLE routines ADD COLUMN weekdays smallint[]
     CHECK (weekdays IS NULL OR (cardinality(weekdays) BETWEEN 1 AND 7
       AND weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]))`,
  'ALTER TABLE routines ADD COLUMN archived_at timestamptz',
  // A routine copied from a team program before this migration keeps the program's title.
  `UPDATE routines r SET origin = 'team'
     WHERE EXISTS (SELECT 1 FROM programs p WHERE p.title = r.title)`,
  `ALTER TABLE routines ADD CONSTRAINT routines_plan_whole CHECK (
     (goal IS NULL AND days_per_week IS NULL AND session_minutes IS NULL
       AND equipment_set IS NULL AND level IS NULL)
     OR (goal IS NOT NULL AND days_per_week IS NOT NULL AND session_minutes IS NOT NULL
       AND equipment_set IS NOT NULL AND level IS NOT NULL)
   )`,
  // When each plan was in use (016/FR-020, FR-021): one open row per member is the active
  // plan; a reactivated plan gains another row, so its statistics cover every stretch.
  `CREATE TABLE routine_activations (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     routine_id uuid NOT NULL REFERENCES routines (id) ON DELETE CASCADE,
     started_at timestamptz NOT NULL,
     ended_at timestamptz,
     CHECK (ended_at IS NULL OR ended_at >= started_at)
   )`,
  'CREATE INDEX routine_activations_routine ON routine_activations (routine_id)',
  `CREATE UNIQUE INDEX routine_activations_open ON routine_activations (account_id)
     WHERE ended_at IS NULL`,
  // A member who already had routines keeps a plan on Today: the newest routine becomes the
  // active one from the day it was made. Runs before row security is forced on the table.
  `INSERT INTO routine_activations (id, account_id, routine_id, started_at)
     SELECT DISTINCT ON (account_id) gen_random_uuid(), account_id, id, created_at
     FROM routines ORDER BY account_id, created_at DESC, id`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON routine_activations TO app_customer',
  'ALTER TABLE routine_activations ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE routine_activations FORCE ROW LEVEL SECURITY',
  `CREATE POLICY routine_activations_account ON routine_activations TO app_customer
     USING (account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)
     WITH CHECK (account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)`,
];

const undo = [
  'DROP TABLE routine_activations',
  'ALTER TABLE routines DROP CONSTRAINT routines_plan_whole',
  'ALTER TABLE routines DROP COLUMN archived_at',
  'ALTER TABLE routines DROP COLUMN weekdays',
  'ALTER TABLE routines DROP COLUMN origin',
  'ALTER TABLE routines DROP COLUMN level',
  'ALTER TABLE routines DROP COLUMN equipment_set',
  'ALTER TABLE routines DROP COLUMN session_minutes',
  'ALTER TABLE routines DROP COLUMN days_per_week',
  'ALTER TABLE routines DROP COLUMN goal',

  // A catalog row that an operator gave a video stays, as a plain library row.
  `DELETE FROM library_exercises e WHERE e.catalog_created
     AND NOT EXISTS (SELECT 1 FROM exercise_videos v WHERE v.exercise_id = e.id)`,
  `UPDATE library_exercises SET
       primary_muscle = CASE WHEN muscle_confirmed THEN primary_muscle
         ELSE catalog_prior->>'primary_muscle' END,
       equipment = catalog_prior->>'equipment'
     WHERE catalog_prior IS NOT NULL`,
  ...['catalog_created', 'catalog_prior', 'alternatives', 'mistakes', 'tips', 'steps',
    'load_place', 'movement', 'level', 'secondary_muscles', 'pattern', 'family', 'name_en', 'slug']
    .map((column) => `ALTER TABLE library_exercises DROP COLUMN ${column}`),
];

async function run(context, statementList) {
  await statementList.reduce(async (previous, statement) => {
    await previous;
    const [sql, replacements] = Array.isArray(statement) ? statement : [statement, undefined];
    await context.sequelize.query(sql, { replacements });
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
