// Spec 029 (FR-046): each paragraph of a diet page has one statement, which the member marks as
// true or false before the paragraph answers it. An empty list shows the text alone.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE diet_pages ADD COLUMN quiz jsonb NOT NULL DEFAULT '[]'
         CHECK (jsonb_typeof(quiz) = 'array')`,
    );
  },

  async down({ context }) {
    await context.sequelize.query('ALTER TABLE diet_pages DROP COLUMN IF EXISTS quiz');
  },
};
