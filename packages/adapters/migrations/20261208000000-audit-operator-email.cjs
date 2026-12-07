// The audit screen names the operator of each row (003/FR-018). app_operator reads only the id
// and email columns of operators; password hashes and second-factor secrets stay with app_auth.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('GRANT SELECT (id, email) ON operators TO app_operator');
  },

  async down({ context }) {
    await context.sequelize.query('REVOKE SELECT (id, email) ON operators FROM app_operator');
  },
};
