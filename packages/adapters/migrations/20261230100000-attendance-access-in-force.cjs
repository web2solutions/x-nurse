// 021/FR-021, 021/FR-025, 023/FR-014: an existing professional attendance
// stays open only while that professional is approved and the member grant
// is confirmed, not ended, and unexpired. professional_may_read already
// encodes that rule for nutrition reads.

const professionalScope = "NULLIF(current_setting('app.professional_id', true), '')::uuid";
const attendanceInForce = 'professional_may_read(grant_id, patient_account_id, NULL)';
const signalInForce = `EXISTS (
       SELECT 1 FROM attendances a
       WHERE a.id = attendance_id
         AND a.professional_id = ${professionalScope}
         AND professional_may_read(a.grant_id, a.patient_account_id, NULL)
     )`;

const statements = [
  'DROP POLICY attendances_professional ON attendances',
  'DROP POLICY attendance_signals_professional ON attendance_signals',
  `CREATE POLICY attendances_professional ON attendances TO app_professional
     USING (professional_id = ${professionalScope} AND ${attendanceInForce})
     WITH CHECK (professional_id = ${professionalScope} AND ${attendanceInForce})`,
  `CREATE POLICY attendance_signals_professional ON attendance_signals TO app_professional
     USING (${signalInForce})
     WITH CHECK (
       sender_professional_id = ${professionalScope}
       AND ${signalInForce}
     )`,
];

const previous = [
  'DROP POLICY attendances_professional ON attendances',
  'DROP POLICY attendance_signals_professional ON attendance_signals',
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
    for (const statement of previous) {
      await context.sequelize.query(statement);
    }
  },
};
