// Backfill fact_kind after the provenance default 'working' (003/FR-031, decision 0007).
// Plasma half-life and tissue duration must stay distinct facts.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `UPDATE product_field_values
          SET fact_kind = field
        WHERE field <> 'halfLife'
          AND (fact_kind IS NULL OR fact_kind = 'working')`,
    );
    await context.sequelize.query(
      `UPDATE product_field_values
          SET fact_kind = CASE
            WHEN value ILIKE '%plasma%'
              AND (value ILIKE '%adipose%' OR value ILIKE '%tissue%' OR value ILIKE '%tecido%')
              THEN 'combined-half-life'
            WHEN value ILIKE '%plasma%' THEN 'plasma-half-life'
            WHEN value ILIKE '%adipose%' OR value ILIKE '%tissue%' OR value ILIKE '%tecido%'
              THEN 'tissue-duration'
            ELSE 'half-life'
          END
        WHERE field = 'halfLife'
          AND (fact_kind IS NULL OR fact_kind IN ('working', 'halfLife'))`,
    );
  },

  async down() {
    // The previous default is not restored: 'working' hid distinct half-life facts.
  },
};
