// Spec 014, delivery 2, plan (XNU-195): the foods planned for each meal of a day, how each planned
// meal ended, and what was ticked in the shopping list of a week.
//
// - A planned food keeps its name, because the food may leave the catalog or be deleted.
// - plan_outcomes.entry_ids holds the diary entries the plan wrote, so undoing removes those and
//   nothing else. It has no foreign key: the member may delete an entry from the diary first.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const accountPolicy = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
  `CREATE POLICY ${table}_account ON ${table} TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
];

const mealSlot = `meal_slot text NOT NULL CHECK (meal_slot IN
       ('breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper'))`;

const statements = [
  `CREATE TABLE plan_items (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     ${mealSlot},
     position integer NOT NULL CHECK (position >= 0),
     food_id uuid REFERENCES foods (id) ON DELETE SET NULL,
     own_food_id uuid REFERENCES own_foods (id) ON DELETE SET NULL,
     food_name text NOT NULL,
     grams numeric(8,3) NOT NULL CHECK (grams > 0),
     CHECK (food_id IS NULL OR own_food_id IS NULL)
   )`,
  'CREATE INDEX plan_items_day ON plan_items (account_id, local_day, meal_slot, position)',
  'CREATE INDEX plan_items_own_food ON plan_items (own_food_id)',
  ...accountPolicy('plan_items'),

  `CREATE TABLE plan_outcomes (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     ${mealSlot},
     outcome text NOT NULL CHECK (outcome IN ('eaten', 'replaced')),
     entry_ids jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (account_id, local_day, meal_slot)
   )`,
  ...accountPolicy('plan_outcomes'),

  `CREATE TABLE shopping_ticks (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     week_start date NOT NULL,
     food_key text NOT NULL CHECK (char_length(food_key) BETWEEN 1 AND 260),
     PRIMARY KEY (account_id, week_start, food_key)
   )`,
  ...accountPolicy('shopping_ticks'),
];

const undo = [
  'DROP TABLE shopping_ticks',
  'DROP TABLE plan_outcomes',
  'DROP TABLE plan_items',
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
