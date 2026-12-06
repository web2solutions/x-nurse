// Catalog on Postgres, first slice of 006/T-003 (XNU-80): product categories, products, and
// product texts in English and Portuguese.
//
// Operators read and write the catalog as app_operator. Public pages read it as app_public, and
// row-level security shows app_public only published products and their texts. Later slices of
// T-003 add the remaining columns of the catalog model (chemistry, tables, images, glossary).

const types = "('peptide', 'steroid', 'SARM', 'supplement', 'supply')";
const grades = "('A', 'B', 'C', 'D')";
const slug = "~ '^[a-z0-9]+(-[a-z0-9]+)*$'";

async function roleExists(context, role) {
  const [rows] = await context.sequelize.query(
    'SELECT 1 FROM pg_roles WHERE rolname = :role',
    { replacements: { role } },
  );
  return rows.length > 0;
}

const statements = [
  `CREATE TABLE product_categories (
     id uuid PRIMARY KEY,
     slug text NOT NULL UNIQUE CHECK (slug ${slug}),
     name_en text NOT NULL CHECK (length(name_en) BETWEEN 1 AND 120),
     name_pt text NOT NULL CHECK (length(name_pt) BETWEEN 1 AND 120),
     color text CHECK (color ~ '^#[0-9a-f]{6}$'),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE products (
     id uuid PRIMARY KEY,
     slug text NOT NULL UNIQUE CHECK (slug ${slug}),
     name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
     type text NOT NULL CHECK (type IN ${types}),
     category_id uuid NOT NULL REFERENCES product_categories (id),
     lifecycle text NOT NULL DEFAULT 'draft' CHECK (lifecycle IN ('draft', 'published', 'archived')),
     evidence_grade text CHECK (evidence_grade IN ${grades}),
     safety_grade text CHECK (safety_grade IN ${grades}),
     regulatory_status text,
     half_life text,
     vial_size text,
     common_dose text,
     primary_route text,
     storage_temperature text,
     needs_refrigeration boolean NOT NULL DEFAULT false,
     content_origin text NOT NULL DEFAULT 'operator',
     last_operator_edit_at timestamptz,
     published_at timestamptz,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX products_category ON products (category_id)',
  'CREATE INDEX products_listing ON products (type, lifecycle, name)',
  `CREATE TABLE product_texts (
     product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
     kind text NOT NULL CHECK (kind IN ('summary', 'description')),
     language text NOT NULL CHECK (language IN ('en', 'pt')),
     body text NOT NULL CHECK (length(body) BETWEEN 1 AND 20000),
     PRIMARY KEY (product_id, kind, language)
   )`,
  'GRANT SELECT, INSERT, UPDATE ON product_categories TO app_operator',
  'GRANT SELECT, INSERT, UPDATE ON products TO app_operator',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON product_texts TO app_operator',
  'GRANT SELECT ON product_categories, products, product_texts TO app_public',
  'ALTER TABLE products ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE product_texts ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY products_operator ON products TO app_operator USING (true) WITH CHECK (true)',
  "CREATE POLICY products_public ON products FOR SELECT TO app_public USING (lifecycle = 'published')",
  'CREATE POLICY product_texts_operator ON product_texts TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY product_texts_public ON product_texts FOR SELECT TO app_public
     USING (EXISTS (SELECT 1 FROM products p WHERE p.id = product_id AND p.lifecycle = 'published'))`,
];

module.exports = {
  async up({ context }) {
    if (!(await roleExists(context, 'app_public'))) {
      await context.sequelize.query('CREATE ROLE app_public NOINHERIT');
    }
    await context.sequelize.query('GRANT app_public TO app_api WITH INHERIT FALSE');
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE product_texts');
    await context.sequelize.query('DROP TABLE products');
    await context.sequelize.query('DROP TABLE product_categories');
    await context.sequelize.query('REVOKE app_public FROM app_api');
    await context.sequelize.query('DROP ROLE IF EXISTS app_public');
  },
};
