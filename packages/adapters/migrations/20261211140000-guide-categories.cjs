// Guide categories and category deletion (003/FR-027, AC-027.1). Catalog editors manage product
// categories (English and Portuguese names and a color) and guide categories (both names). A
// category in use cannot be deleted: products and guide articles reference it with a RESTRICT
// foreign key, and the use case refuses before the database has to.

const statements = [
  `CREATE TABLE guide_categories (
     id uuid PRIMARY KEY,
     slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 120),
     name_en text NOT NULL CHECK (length(btrim(name_en)) BETWEEN 1 AND 120),
     name_pt text NOT NULL CHECK (length(btrim(name_pt)) BETWEEN 1 AND 120),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON guide_categories TO app_operator',
  'GRANT SELECT ON guide_categories TO app_public',
  'GRANT DELETE ON product_categories TO app_operator',
];

const undo = [
  'REVOKE DELETE ON product_categories FROM app_operator',
  'DROP TABLE guide_categories',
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
