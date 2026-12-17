// Spec 014, delivery 1 (XNU-184): the nutrition day. Diary entries gain the meal, the time, the
// name the food had when it was logged, and the member's own food. New account-scoped tables
// hold own foods, favorites, saved meals, water, goals, and the recorded targets.
//
// - diary_entries.food_id becomes optional because an entry may come from an own food. An own
//   food that is deleted settles to NULL on the entry, which keeps its name and nutrients.
// - The names of the entries written before this migration come from the catalog once. The
//   forced policy is lifted for that single statement, since it has no account in scope.
// - recorded_targets holds the target that applies from a day on (014/FR-006).

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const accountPolicy = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
  `CREATE POLICY ${table}_account ON ${table} TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
];

const mealSlots = "('breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper')";

const statements = [
  `CREATE TABLE own_foods (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
     brand text CHECK (char_length(brand) <= 80),
     portion_grams numeric(8,3) NOT NULL CHECK (portion_grams > 0),
     per_100 jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX own_foods_account ON own_foods (account_id, name)',
  ...accountPolicy('own_foods'),

  `ALTER TABLE diary_entries
     ALTER COLUMN food_id DROP NOT NULL,
     ADD COLUMN own_food_id uuid REFERENCES own_foods (id) ON DELETE SET NULL,
     ADD COLUMN food_name text,
     ADD COLUMN meal_slot text CHECK (meal_slot IN ${mealSlots}),
     ADD COLUMN eaten_at time,
     ADD CONSTRAINT diary_entries_one_food CHECK (food_id IS NULL OR own_food_id IS NULL)`,
  'CREATE INDEX diary_entries_own_food ON diary_entries (own_food_id)',
  'ALTER TABLE diary_entries NO FORCE ROW LEVEL SECURITY',
  `UPDATE diary_entries d SET food_name = COALESCE(f.name_pt, f.name_en)
     FROM foods f WHERE f.id = d.food_id`,
  'ALTER TABLE diary_entries FORCE ROW LEVEL SECURITY',

  `CREATE TABLE recorded_targets (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     effective_day date NOT NULL,
     calories integer NOT NULL,
     protein_grams numeric(6,1) NOT NULL,
     carbohydrate_grams numeric(6,1) NOT NULL,
     fat_grams numeric(6,1) NOT NULL,
     PRIMARY KEY (account_id, effective_day)
   )`,
  ...accountPolicy('recorded_targets'),

  `CREATE TABLE favorite_foods (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     food_id uuid REFERENCES foods (id) ON DELETE CASCADE,
     own_food_id uuid REFERENCES own_foods (id) ON DELETE CASCADE,
     created_at timestamptz NOT NULL DEFAULT now(),
     CHECK (num_nonnulls(food_id, own_food_id) = 1)
   )`,
  'CREATE UNIQUE INDEX favorite_foods_catalog ON favorite_foods (account_id, food_id) WHERE food_id IS NOT NULL',
  'CREATE UNIQUE INDEX favorite_foods_own ON favorite_foods (account_id, own_food_id) WHERE own_food_id IS NOT NULL',
  ...accountPolicy('favorite_foods'),

  `CREATE TABLE saved_meals (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX saved_meals_account ON saved_meals (account_id, name)',
  ...accountPolicy('saved_meals'),
  `CREATE TABLE saved_meal_items (
     saved_meal_id uuid NOT NULL REFERENCES saved_meals (id) ON DELETE CASCADE,
     position integer NOT NULL,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     food_id uuid REFERENCES foods (id) ON DELETE CASCADE,
     own_food_id uuid REFERENCES own_foods (id) ON DELETE CASCADE,
     food_name text NOT NULL,
     grams numeric(8,3) NOT NULL CHECK (grams > 0),
     PRIMARY KEY (saved_meal_id, position),
     CHECK (num_nonnulls(food_id, own_food_id) = 1)
   )`,
  ...accountPolicy('saved_meal_items'),

  `CREATE TABLE water_entries (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     millilitres integer NOT NULL CHECK (millilitres BETWEEN 1 AND 5000),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX water_entries_account ON water_entries (account_id, local_day)',
  ...accountPolicy('water_entries'),

  `CREATE TABLE nutrition_goals (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     water_ml integer CHECK (water_ml BETWEEN 250 AND 10000)
   )`,
  ...accountPolicy('nutrition_goals'),
];

// An entry of an own food has no place in the older shape, so undoing removes it.
const undo = [
  'DROP TABLE nutrition_goals',
  'DROP TABLE water_entries',
  'DROP TABLE saved_meal_items',
  'DROP TABLE saved_meals',
  'DROP TABLE favorite_foods',
  'DROP TABLE recorded_targets',
  'ALTER TABLE diary_entries NO FORCE ROW LEVEL SECURITY',
  'DELETE FROM diary_entries WHERE food_id IS NULL',
  'ALTER TABLE diary_entries FORCE ROW LEVEL SECURITY',
  `ALTER TABLE diary_entries
     DROP CONSTRAINT diary_entries_one_food,
     DROP COLUMN own_food_id,
     DROP COLUMN food_name,
     DROP COLUMN meal_slot,
     DROP COLUMN eaten_at,
     ALTER COLUMN food_id SET NOT NULL`,
  'DROP TABLE own_foods',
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
