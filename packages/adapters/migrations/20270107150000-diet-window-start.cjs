// Spec 029 (FR-045): the hour the 16/8 eating window starts. 12 keeps the current 12:00 to 20:00.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE member_diet_choices
         ADD COLUMN window_start smallint NOT NULL DEFAULT 12
         CHECK (window_start BETWEEN 0 AND 16)`,
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      'ALTER TABLE member_diet_choices DROP COLUMN IF EXISTS window_start',
    );
  },
};
