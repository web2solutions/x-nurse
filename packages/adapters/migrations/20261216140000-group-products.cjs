// Group-created compounded products (001/FR-006, 001 §8 Formula component, decision 0019 item
// 17; XNU-174).
//
// - products learns `compounded`, the creator group, the visibility (`group` by default, and
//   only that group sees it), and the review record (who and when a catalog editor decided).
// - product_formula_components holds the composition: name, quantity, and unit per row, all
//   required, in the order the person wrote them.
// - The `compounded` category carries every group product, so the not-null category rule of
//   the catalog stands without forcing a category choice on the customer.
// - The customer role reads the published public catalog plus its own group's products and
//   inserts only compounded rows its own group creates; the public role keeps seeing only
//   published products, now also restricted to public visibility, so a group product reaches
//   the site only after review and publish. Local databases may drift, so every drop is
//   IF EXISTS and every creation IF NOT EXISTS.

const statements = [
  'ALTER TABLE products ADD COLUMN IF NOT EXISTS compounded boolean NOT NULL DEFAULT false',
  'ALTER TABLE products ADD COLUMN IF NOT EXISTS creator_group_id uuid REFERENCES groups (id)',
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public'`,
  'ALTER TABLE products ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES operators (id)',
  'ALTER TABLE products ADD COLUMN IF NOT EXISTS reviewed_at timestamptz',
  'ALTER TABLE products DROP CONSTRAINT IF EXISTS products_visibility_check',
  `ALTER TABLE products ADD CONSTRAINT products_visibility_check
     CHECK (visibility IN ('group', 'public'))`,
  `ALTER TABLE products DROP CONSTRAINT IF EXISTS products_group_review_check`,
  `ALTER TABLE products ADD CONSTRAINT products_group_review_check
     CHECK (reviewed_by IS NULL OR visibility = 'group' OR compounded)`,
  `CREATE TABLE IF NOT EXISTS product_formula_components (
     product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
     position integer NOT NULL CHECK (position >= 0),
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
     quantity numeric NOT NULL CHECK (quantity > 0 AND quantity <= 1000000),
     unit text NOT NULL CHECK (length(unit) BETWEEN 1 AND 40),
     PRIMARY KEY (product_id, position)
   )`,
  `INSERT INTO product_categories (id, slug, name_en, name_pt, color)
   VALUES ('cc3f6a2e-9d4b-4e1a-8c7f-0a2b3c4d5e6f', 'compounded', 'Compounded', 'Manipulados',
     '#7c3aed')
   ON CONFLICT (slug) DO NOTHING`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON product_formula_components TO app_operator',
  'GRANT SELECT ON product_formula_components TO app_public',
  'GRANT SELECT, INSERT ON products TO app_customer',
  'GRANT SELECT, INSERT ON product_formula_components TO app_customer',
  'GRANT SELECT ON product_categories TO app_customer',
  'GRANT SELECT ON product_texts TO app_customer',
  'GRANT SELECT ON product_import_profiles TO app_customer',
  'ALTER TABLE product_formula_components ENABLE ROW LEVEL SECURITY',
  `CREATE POLICY product_formula_components_operator ON product_formula_components TO app_operator
     USING (true) WITH CHECK (true)`,
  `CREATE POLICY product_formula_components_public ON product_formula_components
     FOR SELECT TO app_public
     USING (EXISTS (SELECT 1 FROM products p WHERE p.id = product_id
       AND p.lifecycle = 'published' AND p.visibility = 'public'))`,
  `CREATE POLICY product_formula_components_customer ON product_formula_components
     FOR SELECT TO app_customer
     USING (EXISTS (SELECT 1 FROM products p WHERE p.id = product_id
       AND ((p.lifecycle = 'published' AND p.visibility = 'public')
         OR p.creator_group_id::text = current_setting('app.group_id', true))))`,
  `CREATE POLICY product_formula_components_customer_insert ON product_formula_components
     FOR INSERT TO app_customer
     WITH CHECK (EXISTS (SELECT 1 FROM products p WHERE p.id = product_id
       AND p.compounded AND p.visibility = 'group'
       AND p.creator_group_id::text = current_setting('app.group_id', true)))`,
  'DROP POLICY IF EXISTS products_public ON products',
  `CREATE POLICY products_public ON products FOR SELECT TO app_public
     USING (lifecycle = 'published' AND visibility = 'public')`,
  'DROP POLICY IF EXISTS product_texts_public ON product_texts',
  `CREATE POLICY product_texts_public ON product_texts FOR SELECT TO app_public
     USING (EXISTS (SELECT 1 FROM products p WHERE p.id = product_id
       AND p.lifecycle = 'published' AND p.visibility = 'public'))`,
  `CREATE POLICY products_customer ON products FOR SELECT TO app_customer
     USING ((lifecycle = 'published' AND visibility = 'public')
       OR creator_group_id::text = current_setting('app.group_id', true))`,
  `CREATE POLICY product_texts_customer ON product_texts FOR SELECT TO app_customer
     USING (EXISTS (SELECT 1 FROM products p WHERE p.id = product_id
       AND ((p.lifecycle = 'published' AND p.visibility = 'public')
         OR p.creator_group_id::text = current_setting('app.group_id', true))))`,
  `CREATE POLICY product_import_profiles_customer ON product_import_profiles
     FOR SELECT TO app_customer
     USING (EXISTS (SELECT 1 FROM products p WHERE p.id = product_id
       AND ((p.lifecycle = 'published' AND p.visibility = 'public')
         OR p.creator_group_id::text = current_setting('app.group_id', true))))`,
  `CREATE POLICY products_customer_insert ON products FOR INSERT TO app_customer
     WITH CHECK (compounded AND visibility = 'group'
       AND creator_group_id::text = current_setting('app.group_id', true))`,
];

const undo = [
  'DROP POLICY IF EXISTS product_import_profiles_customer ON product_import_profiles',
  'DROP POLICY IF EXISTS product_texts_customer ON product_texts',
  'DROP POLICY IF EXISTS products_customer_insert ON products',
  'DROP POLICY IF EXISTS products_customer ON products',
  'DROP POLICY IF EXISTS product_texts_public ON product_texts',
  `CREATE POLICY product_texts_public ON product_texts FOR SELECT TO app_public
     USING (EXISTS (SELECT 1 FROM products p WHERE p.id = product_id AND p.lifecycle = 'published'))`,
  'DROP POLICY IF EXISTS products_public ON products',
  `CREATE POLICY products_public ON products FOR SELECT TO app_public
     USING (lifecycle = 'published')`,
  'DROP TABLE IF EXISTS product_formula_components',
  'ALTER TABLE products DROP CONSTRAINT IF EXISTS products_group_review_check',
  'ALTER TABLE products DROP CONSTRAINT IF EXISTS products_visibility_check',
  'ALTER TABLE products DROP COLUMN IF EXISTS reviewed_at',
  'ALTER TABLE products DROP COLUMN IF EXISTS reviewed_by',
  'ALTER TABLE products DROP COLUMN IF EXISTS visibility',
  'ALTER TABLE products DROP COLUMN IF EXISTS creator_group_id',
  'ALTER TABLE products DROP COLUMN IF EXISTS compounded',
  "DELETE FROM product_categories WHERE slug = 'compounded'",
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
