// Compound import profile (006/FR-022): the structured fields a steroid or supplement
// snapshot carries that the short product row does not. Source prose stays on this row
// and the public policy can read the row, but the public query omits source_notes.
// imported_at is the last successful import (006/FR-007). An operator edit is still
// last_operator_edit_at, and a later import skips that product.

const statements = [
  'ALTER TABLE products ADD COLUMN imported_at timestamptz',
  `CREATE TABLE product_import_profiles (
     product_id uuid PRIMARY KEY REFERENCES products (id) ON DELETE CASCADE,
     synonyms text[] NOT NULL DEFAULT '{}',
     product_class text,
     external_id text UNIQUE,
     dose_frequency text,
     cycle_min_weeks integer CHECK (cycle_min_weeks BETWEEN 0 AND 520),
     cycle_max_weeks integer CHECK (cycle_max_weeks BETWEEN 0 AND 520),
     pct_required boolean NOT NULL DEFAULT false,
     ancillary_required boolean NOT NULL DEFAULT false,
     weekly_decay_factor numeric CHECK (weekly_decay_factor BETWEEN 0 AND 1),
     max_efficacy_weeks integer CHECK (max_efficacy_weeks BETWEEN 0 AND 520),
     muscle_growth_score integer CHECK (muscle_growth_score BETWEEN 0 AND 10),
     fat_loss_score integer CHECK (fat_loss_score BETWEEN 0 AND 10),
     strength_score integer CHECK (strength_score BETWEEN 0 AND 10),
     endurance_score integer CHECK (endurance_score BETWEEN 0 AND 10),
     recovery_score integer CHECK (recovery_score BETWEEN 0 AND 10),
     cognition_score integer CHECK (cognition_score BETWEEN 0 AND 10),
     lean_mass_gain_male_lb numeric CHECK (lean_mass_gain_male_lb BETWEEN 0 AND 100),
     lean_mass_gain_female_lb numeric CHECK (lean_mass_gain_female_lb BETWEEN 0 AND 100),
     fat_loss_male_lb numeric CHECK (fat_loss_male_lb BETWEEN 0 AND 100),
     fat_loss_female_lb numeric CHECK (fat_loss_female_lb BETWEEN 0 AND 100),
     source_notes text CHECK (source_notes IS NULL OR length(source_notes) <= 8000)
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON product_import_profiles TO app_operator',
  'GRANT SELECT ON product_import_profiles TO app_public',
  'ALTER TABLE product_import_profiles ENABLE ROW LEVEL SECURITY',
  `CREATE POLICY product_import_profiles_operator ON product_import_profiles
     TO app_operator USING (true) WITH CHECK (true)`,
  `CREATE POLICY product_import_profiles_public ON product_import_profiles
     FOR SELECT TO app_public
     USING (EXISTS (
       SELECT 1 FROM products p WHERE p.id = product_id AND p.lifecycle = 'published'
     ))`,
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE product_import_profiles');
    await context.sequelize.query('ALTER TABLE products DROP COLUMN imported_at');
  },
};
