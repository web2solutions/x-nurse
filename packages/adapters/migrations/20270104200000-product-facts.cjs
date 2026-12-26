// Spec 023 (FR-018, decision 0052, XNU-329): one fact of a product with the public source that says
// it. The rows are curated in the repository; the application only reads them, and they never
// replace a field that an operator edits.

const statements = [
  `CREATE TABLE product_facts (
     product_slug text NOT NULL,
     field text NOT NULL CHECK (field IN (
       'caution', 'plant', 'constituents', 'tradition', 'mechanism', 'formula', 'halfLife',
       'route', 'regulatory', 'storage', 'studies'
     )),
     value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 300),
     source_title text NOT NULL CHECK (char_length(source_title) BETWEEN 1 AND 300),
     source_url text NOT NULL CHECK (source_url LIKE 'https://%' AND char_length(source_url) <= 400),
     PRIMARY KEY (product_slug, field)
   )`,
  'GRANT SELECT ON product_facts TO app_public',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON product_facts TO app_operator',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE product_facts');
  },
};
