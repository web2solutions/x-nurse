// XNU-81 (001/FR-046, FR-019, FR-020): the usage entries of an item never add up to more than its
// total. The application checks the remaining before it writes, but that check reads a snapshot,
// so two concurrent uses or dose confirmations could both pass. This trigger locks the item row,
// so inserts for one item run one at a time, and refuses the entry that would pass the total.
// Rows of the unit of work, which have no total, are not checked.

const statements = [
  `CREATE FUNCTION usage_within_total() RETURNS trigger LANGUAGE plpgsql AS $$
   DECLARE
     total numeric;
     used numeric;
   BEGIN
     SELECT total_mg INTO total FROM inventory_items WHERE id = NEW.item_id FOR UPDATE;
     IF total IS NULL THEN
       RETURN NEW;
     END IF;
     SELECT COALESCE(sum(quantity), 0) INTO used FROM usage_logs WHERE item_id = NEW.item_id;
     IF used + NEW.quantity > total THEN
       RAISE EXCEPTION 'usage_over_remaining' USING ERRCODE = 'check_violation';
     END IF;
     RETURN NEW;
   END
   $$`,
  `CREATE TRIGGER usage_logs_within_total BEFORE INSERT ON usage_logs
     FOR EACH ROW EXECUTE FUNCTION usage_within_total()`,
];

const undo = [
  'DROP TRIGGER usage_logs_within_total ON usage_logs',
  'DROP FUNCTION usage_within_total()',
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
