// S3 part 1 (XNU-81, 001/FR-007..FR-009, FR-046): the customer's inventory on Postgres.
// Items belong to a group and stay behind the group row-level security policy that
// 20261129100000-inventory-items created. The remaining quantity is never stored: it is the
// item total minus the usage log entries (FR-046). Products gain the shelf lives the inventory
// uses for expiry (001 §8 Product, inventory defaults).

const statements = [
  `ALTER TABLE products
     ADD COLUMN sealed_shelf_days integer CHECK (sealed_shelf_days > 0),
     ADD COLUMN reconstituted_shelf_days integer CHECK (reconstituted_shelf_days > 0)`,

  `ALTER TABLE inventory_items
     ADD COLUMN product_id uuid REFERENCES products (id),
     ADD COLUMN product_name text NOT NULL DEFAULT '',
     ADD COLUMN quantity_mode text NOT NULL DEFAULT 'mass'
       CHECK (quantity_mode IN ('mass', 'liquid')),
     ADD COLUMN total_mg numeric NOT NULL DEFAULT 0 CHECK (total_mg >= 0),
     ADD COLUMN concentration_mg_per_ml numeric CHECK (concentration_mg_per_ml > 0),
     ADD COLUMN volume_ml numeric CHECK (volume_ml > 0),
     ADD COLUMN needs_reconstitution boolean NOT NULL DEFAULT false,
     ADD COLUMN reconstituted_on date,
     ADD COLUMN reconstituted_shelf_days integer CHECK (reconstituted_shelf_days > 0),
     ADD COLUMN expires_on date,
     ADD COLUMN nickname text CHECK (char_length(nickname) <= 80),
     ADD COLUMN batch text CHECK (char_length(batch) <= 80),
     ADD COLUMN finished_at timestamptz,
     ADD COLUMN created_at timestamptz NOT NULL DEFAULT now()`,
  `ALTER TABLE inventory_items ADD CONSTRAINT inventory_items_state
     CHECK (state IN ('arriving', 'sealed', 'in_use', 'empty', 'discarded'))`,
  'CREATE INDEX inventory_items_group ON inventory_items (group_id, created_at)',

  'ALTER TABLE usage_logs ALTER COLUMN quantity TYPE numeric',
  `ALTER TABLE usage_logs
     ADD COLUMN kind text NOT NULL DEFAULT 'dose'
       CHECK (kind IN ('dose', 'ad_hoc', 'reconstitution')),
     ADD COLUMN occurred_at timestamptz NOT NULL DEFAULT now()`,
  'CREATE INDEX usage_logs_item ON usage_logs (group_id, item_id)',
];

const undo = [
  'DROP INDEX usage_logs_item',
  'ALTER TABLE usage_logs DROP COLUMN occurred_at, DROP COLUMN kind',
  'ALTER TABLE usage_logs ALTER COLUMN quantity TYPE integer',
  'DROP INDEX inventory_items_group',
  'ALTER TABLE inventory_items DROP CONSTRAINT inventory_items_state',
  `ALTER TABLE inventory_items
     DROP COLUMN created_at, DROP COLUMN finished_at, DROP COLUMN batch, DROP COLUMN nickname,
     DROP COLUMN expires_on, DROP COLUMN reconstituted_shelf_days, DROP COLUMN reconstituted_on,
     DROP COLUMN needs_reconstitution, DROP COLUMN volume_ml, DROP COLUMN concentration_mg_per_ml,
     DROP COLUMN total_mg, DROP COLUMN quantity_mode, DROP COLUMN product_name,
     DROP COLUMN product_id`,
  'ALTER TABLE products DROP COLUMN reconstituted_shelf_days, DROP COLUMN sealed_shelf_days',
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
