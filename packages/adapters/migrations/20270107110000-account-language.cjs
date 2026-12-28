// Spec 032/FR-002, NFR-003: the signed-in account stores English or Portuguese.
// Unknown values never land: the check keeps the column to the two locales.
// Existing rows open in Portuguese. The preference is not health data.

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `ALTER TABLE accounts
         ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'pt'`,
    );
    await context.sequelize.query(
      `DO $$
         BEGIN
           IF NOT EXISTS (
             SELECT 1 FROM pg_constraint WHERE conname = 'accounts_language_locale'
           ) THEN
             ALTER TABLE accounts
               ADD CONSTRAINT accounts_language_locale CHECK (language IN ('en', 'pt'));
           END IF;
         END $$`,
    );
    await context.sequelize.query(
      'GRANT SELECT (language) ON accounts TO app_customer',
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      'REVOKE SELECT (language) ON accounts FROM app_customer',
    );
    await context.sequelize.query(
      `ALTER TABLE accounts
         DROP CONSTRAINT IF EXISTS accounts_language_locale,
         DROP COLUMN IF EXISTS language`,
    );
  },
};
