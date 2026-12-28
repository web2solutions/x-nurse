// Spec 033 (FR-009, FR-010): an approved professional may write granted nutrition sections.

const mayWrite = (section) => `professional_may_write(NULL, account_id, '${section}')`;

const statements = [
  `CREATE OR REPLACE FUNCTION professional_may_write(grant_row uuid, owner uuid, wanted text) RETURNS boolean
     LANGUAGE sql STABLE SECURITY DEFINER
     SET search_path = public
     AS $$ SELECT professional_may_read(grant_row, owner, wanted) $$`,
  'REVOKE ALL ON FUNCTION professional_may_write(uuid, uuid, text) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION professional_may_write(uuid, uuid, text) TO app_professional',

  'GRANT INSERT ON diary_entries TO app_professional',
  `CREATE POLICY diary_entries_professional_write ON diary_entries FOR INSERT TO app_professional
     WITH CHECK (${mayWrite('diary')})`,

  'GRANT INSERT, UPDATE ON weight_records TO app_professional',
  `CREATE POLICY weight_records_professional_insert ON weight_records FOR INSERT TO app_professional
     WITH CHECK (${mayWrite('body')})`,
  `CREATE POLICY weight_records_professional_update ON weight_records FOR UPDATE TO app_professional
     USING (${mayWrite('body')}) WITH CHECK (${mayWrite('body')})`,

  'GRANT INSERT, UPDATE ON measurements TO app_professional',
  `CREATE POLICY measurements_professional_insert ON measurements FOR INSERT TO app_professional
     WITH CHECK (${mayWrite('body')})`,
  `CREATE POLICY measurements_professional_update ON measurements FOR UPDATE TO app_professional
     USING (${mayWrite('body')}) WITH CHECK (${mayWrite('body')})`,

  'GRANT INSERT, UPDATE ON day_check_ins TO app_professional',
  `CREATE POLICY day_check_ins_professional_insert ON day_check_ins FOR INSERT TO app_professional
     WITH CHECK (${mayWrite('record')})`,
  `CREATE POLICY day_check_ins_professional_update ON day_check_ins FOR UPDATE TO app_professional
     USING (${mayWrite('record')}) WITH CHECK (${mayWrite('record')})`,

  'GRANT INSERT, UPDATE ON nutrition_assessments TO app_professional',
  `CREATE POLICY nutrition_assessments_professional_insert ON nutrition_assessments FOR INSERT TO app_professional
     WITH CHECK (${mayWrite('assessment')})`,
  `CREATE POLICY nutrition_assessments_professional_update ON nutrition_assessments FOR UPDATE TO app_professional
     USING (${mayWrite('assessment')}) WITH CHECK (${mayWrite('assessment')})`,

  'GRANT INSERT, UPDATE, DELETE ON plan_items TO app_professional',
  `CREATE POLICY plan_items_professional_insert ON plan_items FOR INSERT TO app_professional
     WITH CHECK (${mayWrite('plan')})`,
  `CREATE POLICY plan_items_professional_update ON plan_items FOR UPDATE TO app_professional
     USING (${mayWrite('plan')}) WITH CHECK (${mayWrite('plan')})`,
  `CREATE POLICY plan_items_professional_delete ON plan_items FOR DELETE TO app_professional
     USING (${mayWrite('plan')})`,

  'GRANT INSERT, UPDATE ON plan_outcomes TO app_professional',
  `CREATE POLICY plan_outcomes_professional_insert ON plan_outcomes FOR INSERT TO app_professional
     WITH CHECK (${mayWrite('plan')})`,
  `CREATE POLICY plan_outcomes_professional_update ON plan_outcomes FOR UPDATE TO app_professional
     USING (${mayWrite('plan')}) WITH CHECK (${mayWrite('plan')})`,
];

const undo = [
  'DROP POLICY plan_outcomes_professional_update ON plan_outcomes',
  'DROP POLICY plan_outcomes_professional_insert ON plan_outcomes',
  'REVOKE INSERT, UPDATE ON plan_outcomes FROM app_professional',
  'DROP POLICY plan_items_professional_delete ON plan_items',
  'DROP POLICY plan_items_professional_update ON plan_items',
  'DROP POLICY plan_items_professional_insert ON plan_items',
  'REVOKE INSERT, UPDATE, DELETE ON plan_items FROM app_professional',
  'DROP POLICY nutrition_assessments_professional_update ON nutrition_assessments',
  'DROP POLICY nutrition_assessments_professional_insert ON nutrition_assessments',
  'REVOKE INSERT, UPDATE ON nutrition_assessments FROM app_professional',
  'DROP POLICY day_check_ins_professional_update ON day_check_ins',
  'DROP POLICY day_check_ins_professional_insert ON day_check_ins',
  'REVOKE INSERT, UPDATE ON day_check_ins FROM app_professional',
  'DROP POLICY measurements_professional_update ON measurements',
  'DROP POLICY measurements_professional_insert ON measurements',
  'REVOKE INSERT, UPDATE ON measurements FROM app_professional',
  'DROP POLICY weight_records_professional_update ON weight_records',
  'DROP POLICY weight_records_professional_insert ON weight_records',
  'REVOKE INSERT, UPDATE ON weight_records FROM app_professional',
  'DROP POLICY diary_entries_professional_write ON diary_entries',
  'REVOKE INSERT ON diary_entries FROM app_professional',
  'DROP FUNCTION professional_may_write(uuid, uuid, text)',
];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    await run(context, statements);
  },
  async down({ context }) {
    await run(context, undo);
  },
};