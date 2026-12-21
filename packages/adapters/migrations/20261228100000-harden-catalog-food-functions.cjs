// XNU-271: SECURITY DEFINER helpers read only public.foods, with pg_temp last,
// so a caller temporary relation cannot replace the catalog.

const statements = [
  `CREATE OR REPLACE FUNCTION catalog_food_status(food uuid)
     RETURNS TABLE(name_pt text, retired boolean)
     LANGUAGE sql
     SECURITY DEFINER
     SET search_path = pg_catalog, public, pg_temp
     AS $$ SELECT name_pt, retired FROM public.foods WHERE id = food $$`,
  `CREATE OR REPLACE FUNCTION lock_catalog_foods(food_ids uuid[])
     RETURNS TABLE(id uuid, name_pt text, retired boolean)
     LANGUAGE sql
     SECURITY DEFINER
     SET search_path = pg_catalog, public, pg_temp
     AS $$ SELECT id, name_pt, retired FROM public.foods WHERE id = ANY(food_ids) FOR UPDATE $$`,
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, statement) => {
      await previous;
      await context.sequelize.query(statement);
    }, Promise.resolve());
  },

  async down({ context }) {
    await context.sequelize.query(
      `CREATE OR REPLACE FUNCTION catalog_food_status(food uuid)
         RETURNS TABLE(name_pt text, retired boolean)
         LANGUAGE sql
         SECURITY DEFINER
         SET search_path = public
         AS $$ SELECT name_pt, retired FROM foods WHERE id = food $$`,
    );
    await context.sequelize.query(
      `CREATE OR REPLACE FUNCTION lock_catalog_foods(food_ids uuid[])
         RETURNS TABLE(id uuid, name_pt text, retired boolean)
         LANGUAGE sql
         SECURITY DEFINER
         SET search_path = public
         AS $$ SELECT id, name_pt, retired FROM foods WHERE id = ANY(food_ids) FOR UPDATE $$`,
    );
  },
};
