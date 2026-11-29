const { DataTypes } = require('sequelize');

const groupPolicy = `
  CREATE POLICY idempotency_keys_group ON idempotency_keys
  USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
  WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
`;

module.exports = {
  async up({ context }) {
    await context.createTable('idempotency_keys', {
      group_id: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true,
      },
      idempotency_key: {
        type: DataTypes.TEXT,
        allowNull: false,
        primaryKey: true,
      },
      response: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      expires_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    });
    await context.sequelize.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_keys TO app_customer',
    );
    await context.sequelize.query('ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY');
    await context.sequelize.query('ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY');
    await context.sequelize.query(groupPolicy);
  },

  async down({ context }) {
    await context.dropTable('idempotency_keys');
  },
};
