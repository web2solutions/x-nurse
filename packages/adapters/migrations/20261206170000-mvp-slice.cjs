const { DataTypes } = require('sequelize');

module.exports = {
  async up({ context }) {
    await context.createTable('catalog_products', {
      id: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      slug: { type: DataTypes.TEXT, allowNull: false, unique: true },
      name: { type: DataTypes.TEXT, allowNull: false },
      product_type: { type: DataTypes.TEXT, allowNull: false },
      summary: { type: DataTypes.TEXT, allowNull: false },
      category: { type: DataTypes.TEXT, allowNull: false },
      status: { type: DataTypes.TEXT, allowNull: false },
      updated_at: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('customer_accounts', {
      id: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      email: { type: DataTypes.TEXT, allowNull: false, unique: true },
      password_hash: { type: DataTypes.TEXT, allowNull: true },
      email_confirmed: { type: DataTypes.BOOLEAN, allowNull: false },
      google_subject: { type: DataTypes.TEXT, allowNull: true },
      group_id: { type: DataTypes.TEXT, allowNull: false },
      time_zone: { type: DataTypes.TEXT, allowNull: false },
      display_name: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('customer_tokens', {
      hash: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      account_id: { type: DataTypes.TEXT, allowNull: false },
      kind: { type: DataTypes.TEXT, allowNull: false },
      expires_at: { type: DataTypes.DATE, allowNull: false },
    });
    await context.createTable('operators', {
      id: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      email: { type: DataTypes.TEXT, allowNull: false, unique: true },
      password_hash: { type: DataTypes.TEXT, allowNull: false },
      totp_secret: { type: DataTypes.TEXT, allowNull: true },
    });
    await context.createTable('payouts', {
      id: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      state: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('customer_doses', {
      id: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      account_id: { type: DataTypes.TEXT, allowNull: false },
      label: { type: DataTypes.TEXT, allowNull: false },
      status: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('customer_alerts', {
      id: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      account_id: { type: DataTypes.TEXT, allowNull: false },
      label: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('customer_inventory', {
      id: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      account_id: { type: DataTypes.TEXT, allowNull: false },
      label: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.createTable('mailbox_messages', {
      id: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
      email: { type: DataTypes.TEXT, allowNull: false },
      kind: { type: DataTypes.TEXT, allowNull: false },
      link: { type: DataTypes.TEXT, allowNull: false },
      saved_at: { type: DataTypes.DATE, allowNull: false },
    });
  },

  async down({ context }) {
    await context.dropTable('mailbox_messages');
    await context.dropTable('customer_inventory');
    await context.dropTable('customer_alerts');
    await context.dropTable('customer_doses');
    await context.dropTable('payouts');
    await context.dropTable('operators');
    await context.dropTable('customer_tokens');
    await context.dropTable('customer_accounts');
    await context.dropTable('catalog_products');
  },
};
