// Spec 021: the public food list reads diet membership from catalog recipes.
// The public role may read those recipe rows. It still receives no source key.

const statements = [
  'GRANT SELECT ON catalog_recipes, catalog_recipe_diets, catalog_recipe_items TO app_public',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query(
      'REVOKE SELECT ON catalog_recipes, catalog_recipe_diets, catalog_recipe_items FROM app_public',
    );
  },
};
