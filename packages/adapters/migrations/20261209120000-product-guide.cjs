// XNU-135, 006/FR-004: the quoted peptide guide lives on the product. The thin columns stay
// in sync for the facts this slice already stored. A missing fact stays null in the JSON.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('ALTER TABLE products ADD COLUMN guide jsonb');
  },

  async down({ context }) {
    await context.sequelize.query('ALTER TABLE products DROP COLUMN guide');
  },
};
