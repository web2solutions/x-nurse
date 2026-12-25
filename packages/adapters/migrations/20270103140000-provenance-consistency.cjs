// Citation fields, fact kind, identity pairs, and FORCE RLS for provenance
// (003/FR-031, decision 0007; 002/FR-031).

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE product_field_values
         ADD COLUMN IF NOT EXISTS fact_kind text NOT NULL DEFAULT 'working'`,
    );
    await context.sequelize.query(
      `UPDATE product_field_values
          SET fact_kind = field
        WHERE field <> 'halfLife' AND fact_kind = 'working'`,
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
        WHERE field = 'halfLife' AND fact_kind = 'working'`,
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values ADD COLUMN IF NOT EXISTS citation_cid text',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values ADD COLUMN IF NOT EXISTS citation_title text',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values ADD COLUMN IF NOT EXISTS citation_journal text',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values ADD COLUMN IF NOT EXISTS citation_year integer',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values ADD COLUMN IF NOT EXISTS citation_public_id text',
    );
    await context.sequelize.query(
      `CREATE TABLE IF NOT EXISTS catalog_identity_pairs (
         id uuid PRIMARY KEY,
         left_slug text NOT NULL,
         right_slug text NOT NULL,
         reason text NOT NULL,
         status text NOT NULL CHECK (status IN ('open', 'resolved')),
         recorded_at timestamptz NOT NULL,
         UNIQUE (left_slug, right_slug)
       )`,
    );
    await context.sequelize.query(
      'GRANT SELECT, INSERT, UPDATE ON catalog_identity_pairs TO app_operator',
    );
    await context.sequelize.query('ALTER TABLE catalog_identity_pairs ENABLE ROW LEVEL SECURITY');
    await context.sequelize.query('ALTER TABLE catalog_identity_pairs FORCE ROW LEVEL SECURITY');
    await context.sequelize.query(
      `CREATE POLICY catalog_identity_pairs_operator ON catalog_identity_pairs
         TO app_operator USING (true) WITH CHECK (true)`,
    );
    await context.sequelize.query('ALTER TABLE product_field_values FORCE ROW LEVEL SECURITY');
    await context.sequelize.query('ALTER TABLE catalog_import_runs FORCE ROW LEVEL SECURITY');
    await context.sequelize.query('ALTER TABLE group_exports FORCE ROW LEVEL SECURITY');
    // Keep USING (true) in this release. The API already published on hosted
    // reads group_exports as app_auth without setting app.export_token.
    // consume on this branch sets that value so a later migration can tighten
    // the policy after the new API is serving (002/FR-031).
    await context.sequelize.query('DROP POLICY IF EXISTS group_exports_auth ON group_exports');
    await context.sequelize.query(
      `CREATE POLICY group_exports_auth ON group_exports
         TO app_auth USING (true) WITH CHECK (true)`,
    );
  },

  async down({ context }) {
    await context.sequelize.query('DROP POLICY IF EXISTS group_exports_auth ON group_exports');
    await context.sequelize.query(
      `CREATE POLICY group_exports_auth ON group_exports
         TO app_auth USING (true) WITH CHECK (true)`,
    );
    await context.sequelize.query('ALTER TABLE group_exports NO FORCE ROW LEVEL SECURITY');
    await context.sequelize.query('ALTER TABLE catalog_import_runs NO FORCE ROW LEVEL SECURITY');
    await context.sequelize.query('ALTER TABLE product_field_values NO FORCE ROW LEVEL SECURITY');
    await context.sequelize.query('DROP TABLE IF EXISTS catalog_identity_pairs');
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP COLUMN IF EXISTS citation_public_id',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP COLUMN IF EXISTS citation_year',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP COLUMN IF EXISTS citation_journal',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP COLUMN IF EXISTS citation_title',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP COLUMN IF EXISTS citation_cid',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP COLUMN IF EXISTS fact_kind',
    );
  },
};
