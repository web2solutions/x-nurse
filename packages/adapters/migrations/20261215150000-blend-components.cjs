// Blend components (006/FR-003 §8, decision 0019 item 12; XNU-170).
//
// - products learns the `blend` type: a product that is a mix of other products.
// - blend_components links a blend to a component. The link always keeps the component's source
//   id; `component_id` stays NULL while the component is not imported, and a later import that
//   brings the component completes the link. A blend with an open link stays a draft and cannot
//   be published until every link points at a product.
// - Operators read and write the links as app_operator, like the rest of the catalog; the
//   public role reads them only while the blend itself is published, mirroring product_texts.

const statements = [
  'ALTER TABLE products DROP CONSTRAINT products_type_check',
  `ALTER TABLE products ADD CONSTRAINT products_type_check
     CHECK (type IN ('peptide', 'steroid', 'SARM', 'supplement', 'supply', 'blend'))`,
  `CREATE TABLE blend_components (
     blend_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
     component_source_id text NOT NULL CHECK (length(component_source_id) BETWEEN 1 AND 160),
     component_id uuid REFERENCES products (id) ON DELETE SET NULL,
     amount text NOT NULL CHECK (length(amount) BETWEEN 1 AND 120),
     PRIMARY KEY (blend_id, component_source_id)
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON blend_components TO app_operator',
  'GRANT SELECT ON blend_components TO app_public',
  'ALTER TABLE blend_components ENABLE ROW LEVEL SECURITY',
  `CREATE POLICY blend_components_operator ON blend_components TO app_operator
     USING (true) WITH CHECK (true)`,
  `CREATE POLICY blend_components_public ON blend_components FOR SELECT TO app_public
     USING (EXISTS (SELECT 1 FROM products p WHERE p.id = blend_id AND p.lifecycle = 'published'))`,
];

const undo = [
  'DROP TABLE blend_components',
  'ALTER TABLE products DROP CONSTRAINT products_type_check',
  `ALTER TABLE products ADD CONSTRAINT products_type_check
     CHECK (type IN ('peptide', 'steroid', 'SARM', 'supplement', 'supply'))`,
];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
  },
};
