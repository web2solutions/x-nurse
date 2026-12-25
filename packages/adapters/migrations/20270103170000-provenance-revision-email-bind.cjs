// Immutable provenance revisions and email-change request binding
// (003/FR-031, decision 0007; 002/FR-029).

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE product_field_values
         ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1`,
    );
    await context.sequelize.query(
      `ALTER TABLE account_tokens
         ADD COLUMN IF NOT EXISTS intended_email text`,
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      'ALTER TABLE account_tokens DROP COLUMN IF EXISTS intended_email',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP COLUMN IF EXISTS revision',
    );
  },
};
