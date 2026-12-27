// 002/FR-026, 003/FR-033. A replaced operator renewal stays recorded. Presenting it
// ends that sign-in. The session id stays stable while the token hash rotates.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('ALTER TABLE operator_sessions ADD COLUMN id uuid');
    await context.sequelize.query('UPDATE operator_sessions SET id = gen_random_uuid() WHERE id IS NULL');
    await context.sequelize.query('ALTER TABLE operator_sessions ALTER COLUMN id SET NOT NULL');
    await context.sequelize.query(
      'ALTER TABLE operator_sessions ADD CONSTRAINT operator_sessions_id_key UNIQUE (id)',
    );
    await context.sequelize.query(`
      CREATE TABLE operator_renewal_spends (
        renewal_hash text PRIMARY KEY,
        session_id uuid NOT NULL REFERENCES operator_sessions (id) ON DELETE CASCADE,
        spent_at timestamptz NOT NULL
      )
    `);
    await context.sequelize.query(
      'GRANT SELECT, INSERT ON operator_renewal_spends TO app_auth',
    );
  },
  async down({ context }) {
    await context.sequelize.query('DROP TABLE operator_renewal_spends');
    await context.sequelize.query(
      'ALTER TABLE operator_sessions DROP CONSTRAINT operator_sessions_id_key',
    );
    await context.sequelize.query('ALTER TABLE operator_sessions DROP COLUMN id');
  },
};
