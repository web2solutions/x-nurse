// 023/FR-002 (T-030). The public food list says what each diet is. The visitor role reads the name
// and the sentence of a diet, and no other column.
module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'GRANT SELECT (slug, name, summary, sort) ON diet_pages TO app_public',
    );
  },
  async down({ context }) {
    await context.sequelize.query(
      'REVOKE SELECT (slug, name, summary, sort) ON diet_pages FROM app_public',
    );
  },
};
