// Spec 037, section 10: a published recipe stays when a food of it leaves the catalog. Members do
// not read a retired food (008), so the dish had no energy and its menu day was not served. This
// gives the values of the foods of catalog recipes only. No category: the food left the catalog.

const statements = [
  `CREATE FUNCTION catalog_dish_foods(recipe_ids uuid[])
     RETURNS TABLE(recipe_id uuid, grams numeric, food_name text, category text,
       glycemic_index numeric, per100 text)
     LANGUAGE sql
     STABLE
     SECURITY DEFINER
     SET search_path = pg_catalog, public, pg_temp
     AS $$
       SELECT i.recipe_id, i.grams, i.food_name, CASE WHEN f.retired THEN NULL ELSE f.category END,
              f.glycemic_index,
              COALESCE((SELECT jsonb_object_agg(n.nutrient, n.working)
                FROM public.food_nutrients n
                WHERE n.food_id = i.food_id AND n.working IS NOT NULL), '{}')::text
       FROM public.catalog_recipe_items i
       JOIN public.foods f ON f.id = i.food_id
       WHERE i.recipe_id = ANY(recipe_ids)
       ORDER BY i.recipe_id, i.position
     $$`,
  'REVOKE ALL ON FUNCTION catalog_dish_foods(uuid[]) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION catalog_dish_foods(uuid[]) TO app_customer',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP FUNCTION IF EXISTS catalog_dish_foods(uuid[])');
  },
};
