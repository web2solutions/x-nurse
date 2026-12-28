// 003/FR-033. A reload renews the operator session from an HttpOnly cookie. Only the
// hash of that renewal credential is stored. Existing sessions keep a null hash and
// cannot renew until the operator signs in again.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'ALTER TABLE operator_sessions ADD COLUMN renewal_hash text UNIQUE',
    );
  },
  async down({ context }) {
    await context.sequelize.query('ALTER TABLE operator_sessions DROP COLUMN renewal_hash');
  },
};
