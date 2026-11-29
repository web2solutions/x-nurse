const { DataTypes } = require('sequelize');

// Accounts stay without row-level security: sign-in looks up the e-mail
// before a group is known. The delete statement still filters by group.
const groupTables = [
  'usage_logs',
  'scheduled_doses',
  'orders',
  'protocols',
  'groups',
];

async function protect(context, table) {
  await context.sequelize.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  );
  await context.sequelize.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
  await context.sequelize.query(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`);
  await context.sequelize.query(`
    CREATE POLICY ${table}_group ON ${table}
    USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
    WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
  `);
}

module.exports = {
  async up({ context }) {
    await context.createTable('usage_logs', {
      id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      group_id: { type: DataTypes.UUID, allowNull: false },
      item_id: { type: DataTypes.UUID, allowNull: false },
      quantity: { type: DataTypes.INTEGER, allowNull: false },
    });
    await context.createTable('scheduled_doses', {
      id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      group_id: { type: DataTypes.UUID, allowNull: false },
      state: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('orders', {
      id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      group_id: { type: DataTypes.UUID, allowNull: false },
      state: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('protocols', {
      id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      group_id: { type: DataTypes.UUID, allowNull: false },
      kind: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('accounts', {
      id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      group_id: { type: DataTypes.UUID, allowNull: false },
    });
    await context.createTable('groups', {
      id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      group_id: { type: DataTypes.UUID, allowNull: false },
    });
    await context.addColumn('inventory_items', 'state', {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: 'sealed',
    });
    await context.sequelize.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON accounts TO app_customer',
    );
    await groupTables.reduce(async (previous, table) => {
      await previous;
      await protect(context, table);
    }, Promise.resolve());
  },

  async down({ context }) {
    await groupTables.reduce(async (previous, table) => {
      await previous;
      await context.dropTable(table);
    }, Promise.resolve());
    await context.dropTable('accounts');
    await context.removeColumn('inventory_items', 'state');
  },
};
