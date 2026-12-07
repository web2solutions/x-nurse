// Backoffice reads (XNU-94, 003/FR-011, FR-021): support and super admin search accounts and
// every operator role reads the aggregate dashboard. The API reads as app_operator with
// column-level grants — never password hashes, tokens, or health rows — and one open row-level
// policy per group table, mirroring products_operator: the role gate in the use case decides
// who may ask, the way the catalog migration already does for products.

const statements = [
  `GRANT SELECT (id, group_id, email, time_zone, email_confirmed_at, created_at)
     ON accounts TO app_operator`,
  'GRANT SELECT (id, group_id, time_zone) ON groups TO app_operator',
  'GRANT SELECT (account_id, last_used_at) ON sessions TO app_operator',
  'GRANT SELECT (id, group_id) ON inventory_items TO app_operator',
  'GRANT SELECT (id, group_id, state) ON protocols TO app_operator',
  'GRANT SELECT (due_on, state) ON scheduled_doses TO app_operator',

  'CREATE POLICY accounts_operator ON accounts TO app_operator USING (true) WITH CHECK (true)',
  'CREATE POLICY groups_operator ON groups TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY inventory_items_operator ON inventory_items
     TO app_operator USING (true) WITH CHECK (true)`,
  'CREATE POLICY protocols_operator ON protocols TO app_operator USING (true) WITH CHECK (true)',
  `CREATE POLICY scheduled_doses_operator ON scheduled_doses
     TO app_operator USING (true) WITH CHECK (true)`,
];

const undo = [
  'DROP POLICY scheduled_doses_operator ON scheduled_doses',
  'DROP POLICY protocols_operator ON protocols',
  'DROP POLICY inventory_items_operator ON inventory_items',
  'DROP POLICY groups_operator ON groups',
  'DROP POLICY accounts_operator ON accounts',
  'REVOKE SELECT (due_on, state) ON scheduled_doses FROM app_operator',
  'REVOKE SELECT (id, group_id, state) ON protocols FROM app_operator',
  'REVOKE SELECT (id, group_id) ON inventory_items FROM app_operator',
  'REVOKE SELECT (account_id, last_used_at) ON sessions FROM app_operator',
  'REVOKE SELECT (id, group_id, time_zone) ON groups FROM app_operator',
  `REVOKE SELECT (id, group_id, email, time_zone, email_confirmed_at, created_at)
     ON accounts FROM app_operator`,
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
