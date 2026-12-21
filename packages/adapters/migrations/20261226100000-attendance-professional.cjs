// Spec 023: a spec 021 professional account opens attendance for a grant in force.
// The earlier customer flag stays, so an attendance names one professional kind.

const professionalScope = "NULLIF(current_setting('app.professional_id', true), '')::uuid";

const statements = [
  'ALTER TABLE attendances ALTER COLUMN professional_account_id DROP NOT NULL',
  'ALTER TABLE attendances ADD COLUMN professional_id uuid REFERENCES professional_accounts (id)',
  'ALTER TABLE attendances ADD COLUMN grant_id uuid REFERENCES nutrition_grants (id)',
  'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_check',
  `ALTER TABLE attendances ADD CONSTRAINT attendances_professional_kind CHECK (
     (
       professional_id IS NOT NULL
       AND professional_account_id IS NULL
       AND grant_id IS NOT NULL
     )
     OR (
       professional_account_id IS NOT NULL
       AND professional_id IS NULL
       AND grant_id IS NULL
       AND professional_account_id <> patient_account_id
     )
   )`,
  'ALTER TABLE attendance_signals ALTER COLUMN sender_account_id DROP NOT NULL',
  `ALTER TABLE attendance_signals
     ADD COLUMN sender_professional_id uuid REFERENCES professional_accounts (id)`,
  `ALTER TABLE attendance_signals ADD CONSTRAINT attendance_signals_sender CHECK (
     (sender_account_id IS NOT NULL AND sender_professional_id IS NULL)
     OR (sender_account_id IS NULL AND sender_professional_id IS NOT NULL)
   )`,
  'CREATE INDEX attendances_professional ON attendances (professional_id)',
  'CREATE INDEX attendances_patient ON attendances (patient_account_id)',
  'GRANT SELECT, INSERT, UPDATE ON attendances TO app_professional',
  'GRANT SELECT, INSERT ON attendance_signals TO app_professional',
  `CREATE POLICY attendances_professional ON attendances TO app_professional
     USING (professional_id = ${professionalScope})
     WITH CHECK (professional_id = ${professionalScope})`,
  `CREATE POLICY attendance_signals_professional ON attendance_signals TO app_professional
     USING (EXISTS (
       SELECT 1 FROM attendances a
       WHERE a.id = attendance_id
         AND a.professional_id = ${professionalScope}
     ))
     WITH CHECK (sender_professional_id = ${professionalScope})`,
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query(
      'DROP POLICY attendance_signals_professional ON attendance_signals',
    );
    await context.sequelize.query('DROP POLICY attendances_professional ON attendances');
    await context.sequelize.query(
      'ALTER TABLE attendance_signals DROP CONSTRAINT attendance_signals_sender',
    );
    await context.sequelize.query(
      'ALTER TABLE attendance_signals DROP COLUMN sender_professional_id',
    );
    await context.sequelize.query(
      'ALTER TABLE attendances DROP CONSTRAINT attendances_professional_kind',
    );
    await context.sequelize.query('ALTER TABLE attendances DROP COLUMN grant_id');
    await context.sequelize.query('ALTER TABLE attendances DROP COLUMN professional_id');
  },
};
