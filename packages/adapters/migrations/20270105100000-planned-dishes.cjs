// Spec 029 (T-032): the dish a planned meal came from. plan_items keeps the foods and grams, which
// are what is eaten; this row only names them.
//
// - The name is kept, because the recipe may leave the catalog and a saved meal may be deleted.
// - fill_id marks a meal written by one fill of the week, so one action undoes that fill (FR-023).
//   A later change of the meal clears it.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const statements = [
  `CREATE TABLE planned_dishes (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     local_day date NOT NULL,
     meal_slot text NOT NULL CHECK (meal_slot IN
       ('breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper')),
     name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
     recipe_id uuid REFERENCES catalog_recipes (id) ON DELETE SET NULL,
     saved_meal_id uuid REFERENCES saved_meals (id) ON DELETE SET NULL,
     scale numeric(6,3) NOT NULL CHECK (scale > 0),
     fill_id uuid,
     PRIMARY KEY (account_id, local_day, meal_slot),
     CHECK (recipe_id IS NULL OR saved_meal_id IS NULL)
   )`,
  'CREATE INDEX planned_dishes_fill ON planned_dishes (account_id, fill_id)',
  'CREATE INDEX planned_dishes_recipe ON planned_dishes (recipe_id)',
  'CREATE INDEX planned_dishes_saved_meal ON planned_dishes (saved_meal_id)',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON planned_dishes TO app_customer',
  'ALTER TABLE planned_dishes ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE planned_dishes FORCE ROW LEVEL SECURITY',
  `CREATE POLICY planned_dishes_account ON planned_dishes TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE planned_dishes');
  },
};
