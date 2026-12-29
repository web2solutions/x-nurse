// 035/AC-016.1, decision 0041. The version in use signs operators in while a release tries the new one,
// and again after a return. It does not know the id of a session, so the database gives it.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'ALTER TABLE operator_sessions ALTER COLUMN id SET DEFAULT gen_random_uuid()',
    );
  },
  async down({ context }) {
    await context.sequelize.query('ALTER TABLE operator_sessions ALTER COLUMN id DROP DEFAULT');
  },
};
