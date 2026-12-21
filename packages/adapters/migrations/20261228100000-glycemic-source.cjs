// Spec 023: a glycemic index keeps the source that published it. The public read
// returns the value and leaves the source off the response.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('ALTER TABLE foods ADD COLUMN glycemic_source text');
  },

  async down({ context }) {
    await context.sequelize.query('ALTER TABLE foods DROP COLUMN glycemic_source');
  },
};
