// 005/FR-026: a public read shows only the recommendations of the published version.
// A later draft stays off the public page until the owner is published again.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'ALTER TABLE guide_recommendations ADD COLUMN published boolean NOT NULL DEFAULT false',
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      'ALTER TABLE guide_recommendations DROP COLUMN IF EXISTS published',
    );
  },
};
