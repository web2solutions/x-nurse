// XNU-135: a guide peptide with no category is still a catalog row. The column stays null.
// The page marks that as a gap. No category is invented to satisfy the old NOT NULL.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('ALTER TABLE products ALTER COLUMN category_id DROP NOT NULL');
  },

  async down({ context }) {
    await context.sequelize.query('ALTER TABLE products ALTER COLUMN category_id SET NOT NULL');
  },
};
