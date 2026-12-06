// Sign-in attempt limits on Postgres (002/FR-021, AC-021.1, XNU-91).
//
// One row per counted attempt. The key is a SHA-256 hash of the action and the address or
// account, so the table holds no raw address or e-mail. Rows older than the window are deleted
// when attempts are taken. The API reaches the table only as app_auth.

const statements = [
  `CREATE TABLE auth_attempts (
     key_hash text NOT NULL,
     attempted_at timestamptz NOT NULL
   )`,
  'CREATE INDEX auth_attempts_key ON auth_attempts (key_hash, attempted_at)',
  'CREATE INDEX auth_attempts_age ON auth_attempts (attempted_at)',
  'GRANT SELECT, INSERT, DELETE ON auth_attempts TO app_auth',
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE auth_attempts');
  },
};
