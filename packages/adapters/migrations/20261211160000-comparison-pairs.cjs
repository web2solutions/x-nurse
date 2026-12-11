// Curated comparison pairs (003/FR-028, AC-028.1; 005/FR-008). Editors suggest up to six pairs
// per product category; both products must be published and belong to that category. The use
// case checks eligibility and the limit while it holds the category row lock, so two editors
// adding at once cannot pass six. Each unordered pair exists once per category.

const statements = [
  `CREATE TABLE comparison_pairs (
     id uuid PRIMARY KEY,
     category_id uuid NOT NULL REFERENCES product_categories (id) ON DELETE RESTRICT,
     first_product uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
     second_product uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
     created_by uuid REFERENCES operators (id),
     created_at timestamptz NOT NULL,
     CHECK (first_product < second_product)
   )`,
  `CREATE UNIQUE INDEX comparison_pairs_unique
     ON comparison_pairs (category_id, first_product, second_product)`,
  'GRANT SELECT, INSERT, DELETE ON comparison_pairs TO app_operator',
  'GRANT SELECT ON comparison_pairs TO app_public',
];

const undo = ['DROP TABLE comparison_pairs'];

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
