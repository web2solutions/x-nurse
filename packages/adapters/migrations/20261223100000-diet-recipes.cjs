// Spec 020 (XNU-219): public diet pages, catalog recipes, and menus. The member's active
// diet and the tags on a saved recipe stay on the account.

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const diets = [
  'cetogenica', 'low-carb', 'mediterranea', 'jejum-intermitente', 'paleo',
  'vegana', 'iifym', 'detox', 'dash', 'atkins',
];
const occasions = [
  'breakfast', 'meal', 'snack', 'dessert', 'pre-training', 'post-training',
];
const dietList = `(${diets.map((diet) => `'${diet}'`).join(', ')})`;
const occasionList = `(${occasions.map((occasion) => `'${occasion}'`).join(', ')})`;

const statements = [
  `CREATE TABLE diet_pages (
     slug text PRIMARY KEY CHECK (slug IN ${dietList}),
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
     summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 400),
     body text NOT NULL CHECK (length(body) BETWEEN 1 AND 8000),
     sort smallint NOT NULL CHECK (sort BETWEEN 1 AND 10)
   )`,
  `CREATE TABLE catalog_recipes (
     id uuid PRIMARY KEY,
     slug text NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 80),
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
     occasion text NOT NULL CHECK (occasion IN ${occasionList}),
     yield_portions numeric(6,2) NOT NULL CHECK (yield_portions > 0),
     steps jsonb NOT NULL
   )`,
  `CREATE TABLE catalog_recipe_diets (
     recipe_id uuid NOT NULL REFERENCES catalog_recipes (id) ON DELETE CASCADE,
     diet_slug text NOT NULL REFERENCES diet_pages (slug) ON DELETE CASCADE,
     PRIMARY KEY (recipe_id, diet_slug)
   )`,
  `CREATE TABLE catalog_recipe_items (
     recipe_id uuid NOT NULL REFERENCES catalog_recipes (id) ON DELETE CASCADE,
     position smallint NOT NULL CHECK (position BETWEEN 1 AND 30),
     food_id uuid NOT NULL REFERENCES foods (id),
     grams numeric(8,3) NOT NULL CHECK (grams > 0),
     PRIMARY KEY (recipe_id, position)
   )`,
  `CREATE TABLE diet_menus (
     diet_slug text NOT NULL REFERENCES diet_pages (slug) ON DELETE CASCADE,
     day_kind text NOT NULL CHECK (day_kind IN ('training', 'rest')),
     occasion text NOT NULL CHECK (occasion IN ${occasionList}),
     recipe_id uuid NOT NULL REFERENCES catalog_recipes (id),
     PRIMARY KEY (diet_slug, day_kind, occasion)
   )`,
  `CREATE TABLE member_diet_choices (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     diet_slug text CHECK (diet_slug IS NULL OR diet_slug IN ${dietList}),
     fasting_window text CHECK (fasting_window IS NULL OR fasting_window IN ('16/8', '5/2')),
     suggestion_dismissed boolean NOT NULL DEFAULT false,
     suggestion_goal text,
     suggestion_has_plan boolean
   )`,
  `CREATE TABLE saved_meal_diets (
     saved_meal_id uuid NOT NULL REFERENCES saved_meals (id) ON DELETE CASCADE,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     diet_slug text NOT NULL CHECK (diet_slug IN ${dietList}),
     PRIMARY KEY (saved_meal_id, diet_slug)
   )`,
  'GRANT SELECT ON diet_pages, catalog_recipes, catalog_recipe_diets, catalog_recipe_items, diet_menus TO app_customer',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON member_diet_choices, saved_meal_diets TO app_customer',
  'ALTER TABLE member_diet_choices ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE member_diet_choices FORCE ROW LEVEL SECURITY',
  `CREATE POLICY member_diet_choices_account ON member_diet_choices TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
  'ALTER TABLE saved_meal_diets ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE saved_meal_diets FORCE ROW LEVEL SECURITY',
  `CREATE POLICY saved_meal_diets_account ON saved_meal_diets TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await [
      'DROP TABLE saved_meal_diets',
      'DROP TABLE member_diet_choices',
      'DROP TABLE diet_menus',
      'DROP TABLE catalog_recipe_items',
      'DROP TABLE catalog_recipe_diets',
      'DROP TABLE catalog_recipes',
      'DROP TABLE diet_pages',
    ].reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },
};
