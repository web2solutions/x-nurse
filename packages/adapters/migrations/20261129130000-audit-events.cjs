const { DataTypes } = require('sequelize');

const forbidChange = `
  CREATE FUNCTION forbid_audit_mutation()
  RETURNS trigger
  LANGUAGE plpgsql
  AS $$
  BEGIN
    RAISE EXCEPTION 'audit rows are append-only';
  END;
  $$
`;

const appendOnly = `
  CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW
  EXECUTE FUNCTION forbid_audit_mutation()
`;

module.exports = {
  async up({ context }) {
    await context.createTable('audit_events', {
      id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      operator_id: { type: DataTypes.TEXT, allowNull: false },
      roles: { type: DataTypes.TEXT, allowNull: false },
      action: { type: DataTypes.TEXT, allowNull: false },
      target: { type: DataTypes.TEXT, allowNull: false },
      before_values: { type: DataTypes.TEXT, allowNull: true },
      after_values: { type: DataTypes.TEXT, allowNull: true },
      occurred_at: { type: DataTypes.DATE, allowNull: false },
      origin: { type: DataTypes.TEXT, allowNull: false },
      result: { type: DataTypes.TEXT, allowNull: false },
      correlation_id: { type: DataTypes.TEXT, allowNull: false },
    });
    await context.sequelize.query(forbidChange);
    await context.sequelize.query(appendOnly);
    await context.sequelize.query(
      'GRANT SELECT, INSERT ON audit_events TO app_customer',
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      'DROP TRIGGER IF EXISTS audit_events_append_only ON audit_events',
    );
    await context.dropTable('audit_events');
    await context.sequelize.query('DROP FUNCTION IF EXISTS forbid_audit_mutation()');
  },
};
