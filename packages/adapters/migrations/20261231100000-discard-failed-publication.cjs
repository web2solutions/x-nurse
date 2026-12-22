// 005/FR-026 (XNU-263): a publish that cannot capture its recommendation set drops the
// publication row it just wrote, so the public latest version stays the previous one.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('GRANT DELETE ON publications TO app_operator');
  },

  async down({ context }) {
    await context.sequelize.query('REVOKE DELETE ON publications FROM app_operator');
  },
};
