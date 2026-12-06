// Customers must never read operator audit rows (ASVS V7, 003/FR-018). The first audit migration
// granted SELECT and INSERT on audit_events to app_customer; this migration takes SELECT back and
// keeps INSERT, because a customer's own account deletion writes an audit row (002/FR-017).
// The backoffice API reads and writes audit rows as the separate app_operator role.

async function roleExists(context, role) {
  const [rows] = await context.sequelize.query(
    'SELECT 1 FROM pg_roles WHERE rolname = :role',
    { replacements: { role } },
  );
  return rows.length > 0;
}

module.exports = {
  async up({ context }) {
    if (!(await roleExists(context, 'app_operator'))) {
      await context.sequelize.query('CREATE ROLE app_operator NOINHERIT');
    }
    await context.sequelize.query('REVOKE SELECT ON audit_events FROM app_customer');
    await context.sequelize.query('GRANT SELECT, INSERT ON audit_events TO app_operator');
  },

  async down({ context }) {
    await context.sequelize.query('REVOKE ALL ON audit_events FROM app_operator');
    await context.sequelize.query('GRANT SELECT ON audit_events TO app_customer');
    await context.sequelize.query('DROP ROLE IF EXISTS app_operator');
  },
};
