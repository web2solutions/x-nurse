// 008/FR-001 (T-030). Eggs were filed under dairy, so nobody found them. They get their own group.
const eggs = `('usda-sr-legacy-172183',
  'usda-sr-legacy-172184',
  'usda-sr-legacy-172191',
  '8e357aa1-13bb-4b52-b3b3-e5b211b1a513',
  'usda-sr-legacy-172189')`;
const groups = `'Carnes', 'Laticínios', 'Grãos', 'Frutas', 'Vegetais', 'Leguminosas',
  'Oleaginosas', 'Óleos e Gorduras', 'Bebidas', 'Doces', 'Frutos do Mar', 'Outros', 'Suplementos'`;

const refile = (from, to) => `UPDATE foods SET category = '${to}'
   WHERE category = '${from}'
     AND id IN (SELECT food_id FROM food_source_ids WHERE source_id IN ${eggs})`;

module.exports = {
  async up({ context }) {
    await context.sequelize.transaction(async (transaction) => {
      const run = (sql) => context.sequelize.query(sql, { transaction });
      await run('ALTER TABLE foods DROP CONSTRAINT foods_category_check');
      await run(`ALTER TABLE foods ADD CONSTRAINT foods_category_check
        CHECK (category IN (${groups}, 'Ovos'))`);
      await run(refile('Laticínios', 'Ovos'));
    });
  },
  async down({ context }) {
    await context.sequelize.transaction(async (transaction) => {
      const run = (sql) => context.sequelize.query(sql, { transaction });
      await run("UPDATE foods SET category = 'Laticínios' WHERE category = 'Ovos'");
      await run('ALTER TABLE foods DROP CONSTRAINT foods_category_check');
      await run(`ALTER TABLE foods ADD CONSTRAINT foods_category_check
        CHECK (category IN (${groups}))`);
    });
  },
};
