// Spec 020 corrections (XNU-246 to XNU-253): an Atkins recipe stores the phase it fits,
// and intermittent fasting stores the two low-energy weekdays the member marks.

const statements = [
  `ALTER TABLE catalog_recipes
     ADD COLUMN phase smallint CHECK (phase IS NULL OR phase BETWEEN 1 AND 4)`,
  `ALTER TABLE member_diet_choices
     ADD COLUMN fasting_low_days smallint[] NOT NULL DEFAULT '{}'`,
  `ALTER TABLE member_diet_choices
     ADD CONSTRAINT member_diet_choices_low_days
     CHECK (
       cardinality(fasting_low_days) <= 2
       AND fasting_low_days <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]
     )`,
  // Member reads hide retired foods (008). The recipe still has to name that food.
  'ALTER TABLE catalog_recipe_items ADD COLUMN food_name text',
  `UPDATE catalog_recipe_items i
     SET food_name = f.name_pt
     FROM foods f
     WHERE f.id = i.food_id AND i.food_name IS NULL`,
  `UPDATE catalog_recipe_items SET food_name = 'Alimento retirado' WHERE food_name IS NULL`,
  'ALTER TABLE catalog_recipe_items ALTER COLUMN food_name SET NOT NULL',
  `CREATE FUNCTION catalog_food_status(food uuid)
     RETURNS TABLE(name_pt text, retired boolean)
     LANGUAGE sql
     SECURITY DEFINER
     SET search_path = public
     AS $$ SELECT name_pt, retired FROM foods WHERE id = food $$`,
  'REVOKE ALL ON FUNCTION catalog_food_status(uuid) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION catalog_food_status(uuid) TO app_customer',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP FUNCTION IF EXISTS catalog_food_status(uuid)');
    await context.sequelize.query(
      'ALTER TABLE catalog_recipe_items DROP COLUMN IF EXISTS food_name',
    );
    await context.sequelize.query(
      'ALTER TABLE member_diet_choices DROP CONSTRAINT IF EXISTS member_diet_choices_low_days',
    );
    await context.sequelize.query(
      'ALTER TABLE member_diet_choices DROP COLUMN IF EXISTS fasting_low_days',
    );
    await context.sequelize.query('ALTER TABLE catalog_recipes DROP COLUMN IF EXISTS phase');
  },
};
