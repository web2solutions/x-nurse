// 003/AC-006.2. The active half-life stays on products for every public and
// household read. A row with a null value is an explicit removal in the editor.
module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `CREATE TABLE product_half_life_drafts (
         product_id uuid PRIMARY KEY REFERENCES products (id) ON DELETE CASCADE,
         value text
       )`,
    );
    await context.sequelize.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON product_half_life_drafts TO app_operator',
    );
    await context.sequelize.query('ALTER TABLE product_half_life_drafts ENABLE ROW LEVEL SECURITY');
    await context.sequelize.query(
      `CREATE POLICY product_half_life_drafts_operator ON product_half_life_drafts
         TO app_operator USING (true) WITH CHECK (true)`,
    );
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE IF EXISTS product_half_life_drafts');
  },
};
