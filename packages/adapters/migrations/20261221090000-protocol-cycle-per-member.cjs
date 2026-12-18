// 001/FR-015 (XNU-205): one open cycle per product and member, not per product and group.
// FR-013's "one cycle per substance and member" always meant per member, but the index created
// with 20261207150000-protocols-and-doses enforced a single non-completed protocol per product
// for the whole group, which FR-015 (one substance used by several members, each with their own
// dose) contradicts. The partial unique index now includes member_id: a second member can hold
// an open cycle of the same product, while a second open cycle for the same member is still
// refused (AC-013.1), now by protocols_open_product_member.

const statements = [
  'DROP INDEX protocols_open_product',
  `CREATE UNIQUE INDEX protocols_open_product_member ON protocols (group_id, product_id, member_id)
     WHERE state <> 'completed' AND product_id IS NOT NULL`,
];

const undo = [
  'DROP INDEX protocols_open_product_member',
  `CREATE UNIQUE INDEX protocols_open_product ON protocols (group_id, product_id)
     WHERE state <> 'completed' AND product_id IS NOT NULL`,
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
