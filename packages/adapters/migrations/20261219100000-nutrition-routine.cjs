// Spec 014, delivery 3, routine (XNU-197).
//
// - day_check_ins: how a day went (014/FR-060). The answers are about health, so they are sealed
//   in one column like the assessment.
// - nutrition_reminders: one row per account; both switches start off (014/FR-061).
// - nutrition_reminder_sends: what the job already sent, so a repeated call sends nothing twice.
//
// The job role reads the reminders that are on and, by column, which meals of those accounts have
// an entry. It has no grant on the food, the grams, or the nutrients (014/FR-062).

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";
const clock = "'^([01][0-9]|2[0-3]):[0-5][0-9]$'";

const accountTable = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
  `CREATE POLICY ${table}_account ON ${table} TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
];

const statements = [
  `CREATE TABLE day_check_ins (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     answers_sealed text NOT NULL,
     PRIMARY KEY (account_id, local_day)
   )`,
  ...accountTable('day_check_ins'),
  `CREATE TABLE nutrition_reminders (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     meals_enabled boolean NOT NULL DEFAULT false,
     meal_times jsonb NOT NULL,
     water_enabled boolean NOT NULL DEFAULT false,
     water_start text NOT NULL CHECK (water_start ~ ${clock}),
     water_end text NOT NULL CHECK (water_end ~ ${clock}),
     water_every_minutes integer NOT NULL CHECK (water_every_minutes BETWEEN 60 AND 240),
     CHECK (water_start < water_end)
   )`,
  ...accountTable('nutrition_reminders'),
  'GRANT SELECT ON nutrition_reminders TO app_job',
  `CREATE POLICY nutrition_reminders_job ON nutrition_reminders FOR SELECT TO app_job
     USING (meals_enabled OR water_enabled)`,
  `CREATE TABLE nutrition_reminder_sends (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     reminder_key text NOT NULL,
     PRIMARY KEY (account_id, local_day, reminder_key)
   )`,
  'GRANT SELECT, INSERT, DELETE ON nutrition_reminder_sends TO app_job',
  'ALTER TABLE nutrition_reminder_sends ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE nutrition_reminder_sends FORCE ROW LEVEL SECURITY',
  `CREATE POLICY nutrition_reminder_sends_job ON nutrition_reminder_sends TO app_job
     USING (true) WITH CHECK (true)`,
  'GRANT SELECT (account_id, local_day, meal_slot) ON diary_entries TO app_job',
  `CREATE POLICY diary_entries_job_meals ON diary_entries FOR SELECT TO app_job
     USING (EXISTS (SELECT 1 FROM nutrition_reminders r
                     WHERE r.account_id = diary_entries.account_id AND r.meals_enabled))`,
];

const undo = [
  'DROP POLICY diary_entries_job_meals ON diary_entries',
  'REVOKE SELECT (account_id, local_day, meal_slot) ON diary_entries FROM app_job',
  'DROP TABLE nutrition_reminder_sends',
  'DROP TABLE nutrition_reminders',
  'DROP TABLE day_check_ins',
];

const run = (context, list) => list.reduce(async (previous, sql) => {
  await previous;
  await context.sequelize.query(sql);
}, Promise.resolve());

module.exports = {
  async up({ context }) {
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
  },
};
