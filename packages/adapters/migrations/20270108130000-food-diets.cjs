// 023/FR-004 (T-029). The diets a food was reviewed as fitting. Null means no review, and it is
// never read as a fit. The column follows the grants and the row policies foods already has.
module.exports = {
  async up({ context }) {
    await context.sequelize.query('ALTER TABLE foods ADD COLUMN diets text[]');
  },
  async down({ context }) {
    await context.sequelize.query('ALTER TABLE foods DROP COLUMN diets');
  },
};
