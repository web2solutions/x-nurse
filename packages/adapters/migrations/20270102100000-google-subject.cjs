// Google sign-in (001/FR-001, 002/FR-004, decision 0038): the Google subject lives on the
// account. A Google-only account has no password row.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE accounts
         ADD COLUMN IF NOT EXISTS google_subject text`,
    );
    await context.sequelize.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS accounts_google_subject
         ON accounts (google_subject)
         WHERE google_subject IS NOT NULL`,
    );
  },

  async down({ context }) {
    await context.sequelize.query('DROP INDEX IF EXISTS accounts_google_subject');
    await context.sequelize.query(
      'ALTER TABLE accounts DROP COLUMN IF EXISTS google_subject',
    );
  },
};
