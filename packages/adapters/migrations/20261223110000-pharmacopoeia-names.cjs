// Spec 021: a scientific name keeps the source that stated it. The public read
// returns the name and leaves the source off the response.

const statements = [
  'ALTER TABLE foods ADD COLUMN scientific_name_source text',
  'ALTER TABLE products ADD COLUMN scientific_name_source text',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('ALTER TABLE products DROP COLUMN scientific_name_source');
    await context.sequelize.query('ALTER TABLE foods DROP COLUMN scientific_name_source');
  },
};
