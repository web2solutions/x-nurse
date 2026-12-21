// XNU-251: copying a catalog recipe locks each ingredient until the meal write ends,
// so a retirement cannot land between the availability check and the copy.

const statements = [
  `CREATE FUNCTION lock_catalog_foods(food_ids uuid[])
     RETURNS TABLE(id uuid, name_pt text, retired boolean)
     LANGUAGE sql
     SECURITY DEFINER
     SET search_path = public
     AS $$ SELECT id, name_pt, retired FROM foods WHERE id = ANY(food_ids) FOR UPDATE $$`,
  'REVOKE ALL ON FUNCTION lock_catalog_foods(uuid[]) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION lock_catalog_foods(uuid[]) TO app_customer',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP FUNCTION IF EXISTS lock_catalog_foods(uuid[])');
  },
};
