// Drop the leftover fact_kind default 'working' (003/FR-031, decision 0007).
// Classification treats 'working' as absent; new rows must name the fact kind.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `UPDATE product_field_values
          SET fact_kind = field
        WHERE field <> 'halfLife'
          AND (fact_kind IS NULL OR fact_kind = 'working')`,
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values ALTER COLUMN fact_kind DROP DEFAULT',
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      "ALTER TABLE product_field_values ALTER COLUMN fact_kind SET DEFAULT 'working'",
    );
  },
};
