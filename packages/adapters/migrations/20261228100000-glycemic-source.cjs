// Spec 023: a glycemic index keeps the source that published it. The public read
// returns the value and leaves the source off the response.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('ALTER TABLE foods ADD COLUMN glycemic_source text');
  },

  async down({ context }) {
    await context.sequelize.query(
      'UPDATE foods SET glycemic_index = NULL WHERE glycemic_source IS NOT NULL',
    );
    await context.sequelize.query('ALTER TABLE foods DROP COLUMN glycemic_source');
  },
};
