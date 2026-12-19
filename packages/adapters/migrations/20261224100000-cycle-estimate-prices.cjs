// 022/FR-001: the reference unit price the cycle estimate fills, when the import kept one.
// No variant code is stored with the price. A missing price stays null.

const statements = [
  `ALTER TABLE products
     ADD COLUMN reference_unit_price_usd numeric CHECK (reference_unit_price_usd IS NULL OR reference_unit_price_usd >= 0),
     ADD COLUMN second_reference_unit_price_usd numeric CHECK (second_reference_unit_price_usd IS NULL OR second_reference_unit_price_usd >= 0)`,
];

const undo = [
  'ALTER TABLE products DROP COLUMN IF EXISTS second_reference_unit_price_usd, DROP COLUMN IF EXISTS reference_unit_price_usd',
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
