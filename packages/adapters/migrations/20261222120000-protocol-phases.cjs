// XNU-212, 001/FR-016 (AC-016.1): a member's use carries ordered titration phases. Each phase
// keeps its dose and its end condition; the schedule reads the current phase's dose. Null means
// the use holds a single dose, the shape every existing row already has.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('ALTER TABLE protocols ADD COLUMN phases jsonb');
  },

  async down({ context }) {
    await context.sequelize.query('ALTER TABLE protocols DROP COLUMN phases');
  },
};
