// Database checks for identity-pair order, source class, and opaque source keys
// (003/FR-031, decision 0007).

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE catalog_identity_pairs
         ADD CONSTRAINT catalog_identity_pairs_canonical_order
         CHECK (left_slug < right_slug)`,
    );
    await context.sequelize.query(
      `ALTER TABLE product_field_values
         ADD CONSTRAINT product_field_values_class_check
         CHECK (class IN ('import', 'x-synth', 'pubchem', 'publication', 'catalog', 'community'))`,
    );
    await context.sequelize.query(
      `ALTER TABLE product_field_values
         ADD CONSTRAINT product_field_values_source_key_check
         CHECK (
           source_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
           AND char_length(source_key) <= 120
           AND source_key <> 'localhost'
         )`,
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP CONSTRAINT IF EXISTS product_field_values_source_key_check',
    );
    await context.sequelize.query(
      'ALTER TABLE product_field_values DROP CONSTRAINT IF EXISTS product_field_values_class_check',
    );
    await context.sequelize.query(
      'ALTER TABLE catalog_identity_pairs DROP CONSTRAINT IF EXISTS catalog_identity_pairs_canonical_order',
    );
  },
};
