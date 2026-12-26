// Spec 023 (FR-007, FR-010, XNU-329): harm control crosses substance types. A seeded context
// ties an item of any type to a collateral and keeps the fact it came from. The public read
// never returns the source. A context an operator stored has none.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'ALTER TABLE harm_control_contexts ADD COLUMN source text CHECK (source IS NULL OR char_length(source) BETWEEN 1 AND 400)',
    );
  },

  async down({ context }) {
    await context.sequelize.query('ALTER TABLE harm_control_contexts DROP COLUMN source');
  },
};
