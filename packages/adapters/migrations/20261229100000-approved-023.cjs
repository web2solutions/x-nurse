// Spec 023 approved 2026-12-21: operator identity-check and test sessions,
// patient deletion of a recording, account deletion removes the recording,
// and prepared-food ingredient scientific names stored only with a source.

const statements = [
  'ALTER TABLE attendances ADD COLUMN operator_id uuid REFERENCES operators (id)',
  `ALTER TABLE attendances ADD COLUMN purpose text
     CHECK (purpose IS NULL OR purpose IN ('kyc', 'test'))`,
  'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_professional_kind',
  `ALTER TABLE attendances ADD CONSTRAINT attendances_party_kind CHECK (
     (
       professional_id IS NOT NULL
       AND professional_account_id IS NULL
       AND operator_id IS NULL
       AND grant_id IS NOT NULL
       AND purpose IS NULL
     )
     OR (
       professional_account_id IS NOT NULL
       AND professional_id IS NULL
       AND operator_id IS NULL
       AND grant_id IS NULL
       AND purpose IS NULL
       AND professional_account_id <> patient_account_id
     )
     OR (
       operator_id IS NOT NULL
       AND professional_id IS NULL
       AND professional_account_id IS NULL
       AND grant_id IS NULL
       AND purpose IN ('kyc', 'test')
     )
   )`,
  'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_patient_account_id_fkey',
  `ALTER TABLE attendances
     ADD CONSTRAINT attendances_patient_account_id_fkey
     FOREIGN KEY (patient_account_id) REFERENCES accounts (id) ON DELETE CASCADE`,
  'ALTER TABLE attendances DROP CONSTRAINT IF EXISTS attendances_professional_account_id_fkey',
  `ALTER TABLE attendances
     ADD CONSTRAINT attendances_professional_account_id_fkey
     FOREIGN KEY (professional_account_id) REFERENCES accounts (id) ON DELETE CASCADE`,
  `ALTER TABLE attendance_signals
     ADD COLUMN sender_operator_id uuid REFERENCES operators (id)`,
  'ALTER TABLE attendance_signals DROP CONSTRAINT IF EXISTS attendance_signals_sender',
  `ALTER TABLE attendance_signals ADD CONSTRAINT attendance_signals_sender CHECK (
     (
       sender_account_id IS NOT NULL
       AND sender_professional_id IS NULL
       AND sender_operator_id IS NULL
     )
     OR (
       sender_account_id IS NULL
       AND sender_professional_id IS NOT NULL
       AND sender_operator_id IS NULL
     )
     OR (
       sender_account_id IS NULL
       AND sender_professional_id IS NULL
       AND sender_operator_id IS NOT NULL
     )
   )`,
  'GRANT SELECT (ended_at) ON nutrition_grants TO app_professional',
  'GRANT SELECT, INSERT, UPDATE ON attendances TO app_operator',
  'GRANT SELECT, INSERT ON attendance_signals TO app_operator',
  'GRANT SELECT ON accounts TO app_operator',
  `CREATE POLICY attendances_operator ON attendances TO app_operator
     USING (operator_id = NULLIF(current_setting('app.operator_id', true), '')::uuid)
     WITH CHECK (operator_id = NULLIF(current_setting('app.operator_id', true), '')::uuid)`,
  `CREATE POLICY attendance_signals_operator ON attendance_signals TO app_operator
     USING (EXISTS (
       SELECT 1 FROM attendances a
       WHERE a.id = attendance_id
         AND a.operator_id = NULLIF(current_setting('app.operator_id', true), '')::uuid
     ))
     WITH CHECK (
       sender_operator_id = NULLIF(current_setting('app.operator_id', true), '')::uuid
     )`,
  `CREATE TABLE food_ingredient_scientific_names (
     food_id uuid NOT NULL REFERENCES foods (id) ON DELETE CASCADE,
     ingredient text NOT NULL CHECK (char_length(ingredient) BETWEEN 1 AND 160),
     scientific_name text NOT NULL CHECK (char_length(scientific_name) BETWEEN 1 AND 160),
     source text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 240),
     PRIMARY KEY (food_id, ingredient)
   )`,
  'GRANT SELECT ON food_ingredient_scientific_names TO app_public',
  'GRANT SELECT ON food_ingredient_scientific_names TO app_customer',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON food_ingredient_scientific_names TO app_operator',
  'ALTER TABLE food_ingredient_scientific_names ENABLE ROW LEVEL SECURITY',
  `CREATE POLICY food_ingredient_scientific_names_operator
     ON food_ingredient_scientific_names TO app_operator USING (true) WITH CHECK (true)`,
  `CREATE POLICY food_ingredient_scientific_names_read
     ON food_ingredient_scientific_names FOR SELECT TO app_customer, app_public
     USING (EXISTS (
       SELECT 1 FROM foods f
       WHERE f.id = food_id AND NOT f.retired
     ))`,
];

const downStatements = [
  'DROP TABLE food_ingredient_scientific_names',
  'DROP POLICY attendance_signals_operator ON attendance_signals',
  'DROP POLICY attendances_operator ON attendances',
  'REVOKE SELECT, INSERT, UPDATE ON attendances FROM app_operator',
  'REVOKE SELECT, INSERT ON attendance_signals FROM app_operator',
  'REVOKE SELECT ON accounts FROM app_operator',
  'REVOKE SELECT (ended_at) ON nutrition_grants FROM app_professional',
  'ALTER TABLE attendance_signals DROP CONSTRAINT attendance_signals_sender',
  'ALTER TABLE attendance_signals DROP COLUMN sender_operator_id',
  `ALTER TABLE attendance_signals ADD CONSTRAINT attendance_signals_sender CHECK (
     (sender_account_id IS NOT NULL AND sender_professional_id IS NULL)
     OR (sender_account_id IS NULL AND sender_professional_id IS NOT NULL)
   )`,
  'ALTER TABLE attendances DROP CONSTRAINT attendances_party_kind',
  'ALTER TABLE attendances DROP COLUMN purpose',
  'ALTER TABLE attendances DROP COLUMN operator_id',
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
];

function keepsOperatorHistory(value) {
  return value === true || value === 't' || value === 'true';
}

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  // 002/NFR-008: refuse before any drop when operator rows cannot fit the previous schema.
  // The check and the statements share one transaction, so a refusal leaves schema and data.
  async down({ context }) {
    const sequelize = context.sequelize;
    await sequelize.transaction(async (transaction) => {
      const [rows] = await sequelize.query(
        `SELECT
           EXISTS (SELECT 1 FROM attendances WHERE operator_id IS NOT NULL) AS operator_attendance,
           EXISTS (
             SELECT 1 FROM attendance_signals WHERE sender_operator_id IS NOT NULL
           ) AS operator_signal`,
        { transaction },
      );
      const found = rows[0] ?? {};
      if (
        keepsOperatorHistory(found.operator_attendance)
        || keepsOperatorHistory(found.operator_signal)
      ) {
        throw new Error(
          'approved-023 rollback refused: operator attendance history cannot be represented by the previous schema',
        );
      }
      for (const statement of downStatements) {
        await sequelize.query(statement, { transaction });
      }
    });
  },
};
