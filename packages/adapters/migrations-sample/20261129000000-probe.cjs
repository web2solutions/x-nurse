const { DataTypes } = require('sequelize');

module.exports = {
  async up({ context }) {
    await context.createTable('migration_probe', {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        primaryKey: true,
        autoIncrement: true,
      },
    });
  },

  async down({ context }) {
    await context.dropTable('migration_probe');
  },
};
