// Spec 029 (FR-047): what a diet leaves out and the most one portion may have, as the reviewed
// file of the catalog states them. Null until the catalog is imported again.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE diet_pages ADD COLUMN limits jsonb
         CHECK (limits IS NULL OR jsonb_typeof(limits) = 'object')`,
    );
  },

  async down({ context }) {
    await context.sequelize.query('ALTER TABLE diet_pages DROP COLUMN IF EXISTS limits');
  },
};
