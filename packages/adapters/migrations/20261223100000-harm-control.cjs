// Spec 021: scientific name and glycemic index stay null until a source states them.
// A stack is a control stack only when the operator marks it. Attendance consent and
// the sealed recording belong to one professional and one patient.

const statements = [
  'ALTER TABLE foods ADD COLUMN scientific_name text',
  'ALTER TABLE foods ADD COLUMN glycemic_index numeric',
  'ALTER TABLE products ADD COLUMN scientific_name text',
  'ALTER TABLE stacks ADD COLUMN control_stack boolean NOT NULL DEFAULT false',
  'ALTER TABLE accounts ADD COLUMN professional boolean NOT NULL DEFAULT false',
  `CREATE TABLE attendances (
     id uuid PRIMARY KEY,
     professional_account_id uuid NOT NULL REFERENCES accounts (id),
     patient_account_id uuid NOT NULL REFERENCES accounts (id),
     professional_consent boolean NOT NULL DEFAULT false,
     patient_consent boolean NOT NULL DEFAULT false,
     recording_sealed text,
     created_at timestamptz NOT NULL DEFAULT now(),
     CHECK (professional_account_id <> patient_account_id)
   )`,
  `CREATE TABLE attendance_signals (
     id uuid PRIMARY KEY,
     attendance_id uuid NOT NULL REFERENCES attendances (id) ON DELETE CASCADE,
     sender_account_id uuid NOT NULL REFERENCES accounts (id),
     kind text NOT NULL CHECK (kind IN ('offer', 'answer', 'ice')),
     payload text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE INDEX attendance_signals_attendance ON attendance_signals (attendance_id, created_at)',
  'GRANT SELECT, INSERT, UPDATE ON attendances TO app_customer',
  'GRANT SELECT, INSERT ON attendance_signals TO app_customer',
  'ALTER TABLE attendances ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE attendances FORCE ROW LEVEL SECURITY',
  'ALTER TABLE attendance_signals ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE attendance_signals FORCE ROW LEVEL SECURITY',
  `CREATE POLICY attendances_party ON attendances TO app_customer
     USING (
       professional_account_id = NULLIF(current_setting('app.account_id', true), '')::uuid
       OR patient_account_id = NULLIF(current_setting('app.account_id', true), '')::uuid
     )
     WITH CHECK (
       professional_account_id = NULLIF(current_setting('app.account_id', true), '')::uuid
       OR patient_account_id = NULLIF(current_setting('app.account_id', true), '')::uuid
     )`,
  `CREATE POLICY attendance_signals_party ON attendance_signals TO app_customer
     USING (EXISTS (
       SELECT 1 FROM attendances a
       WHERE a.id = attendance_id
         AND (
           a.professional_account_id = NULLIF(current_setting('app.account_id', true), '')::uuid
           OR a.patient_account_id = NULLIF(current_setting('app.account_id', true), '')::uuid
         )
     ))
     WITH CHECK (sender_account_id = NULLIF(current_setting('app.account_id', true), '')::uuid)`,
  'GRANT SELECT ON accounts TO app_customer',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    await context.sequelize.query('DROP TABLE attendance_signals');
    await context.sequelize.query('DROP TABLE attendances');
    await context.sequelize.query('ALTER TABLE accounts DROP COLUMN professional');
    await context.sequelize.query('ALTER TABLE stacks DROP COLUMN control_stack');
    await context.sequelize.query('ALTER TABLE products DROP COLUMN scientific_name');
    await context.sequelize.query('ALTER TABLE foods DROP COLUMN glycemic_index');
    await context.sequelize.query('ALTER TABLE foods DROP COLUMN scientific_name');
  },
};
