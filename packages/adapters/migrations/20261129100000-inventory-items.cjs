const { DataTypes } = require('sequelize');

const groupPolicy = `
  CREATE POLICY inventory_items_group ON inventory_items
  USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
  WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
`;

// Roles are cluster-wide, not per-database: a second database on the same server (the
// isolated e2e databases of XNU-135) already has them. Create only when missing.
async function roleExists(context, role) {
  const [rows] = await context.sequelize.query(
    'SELECT 1 FROM pg_roles WHERE rolname = :role',
    { replacements: { role } },
  );
  return rows.length > 0;
}

module.exports = {
  async up({ context }) {
    await context.createTable('inventory_items', {
      id: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true,
      },
      group_id: {
        type: DataTypes.UUID,
        allowNull: false,
      },
    });
    if (!(await roleExists(context, 'app_customer'))) {
      await context.sequelize.query('CREATE ROLE app_customer NOINHERIT');
    }
    await context.sequelize.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON inventory_items TO app_customer',
    );
    await context.sequelize.query('ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY');
    await context.sequelize.query('ALTER TABLE inventory_items FORCE ROW LEVEL SECURITY');
    await context.sequelize.query(groupPolicy);
  },

  async down({ context }) {
    await context.dropTable('inventory_items');
    await context.sequelize.query('DROP ROLE IF EXISTS app_customer');
  },
};
