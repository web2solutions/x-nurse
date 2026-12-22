// Spec 025 (XNU-290): accepting one part leaves the other parts open.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE prescription_suggestions
         ADD COLUMN IF NOT EXISTS accepted_parts text[] NOT NULL DEFAULT '{}'`,
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      'ALTER TABLE prescription_suggestions DROP COLUMN IF EXISTS accepted_parts',
    );
  },
};
