// Spec 028/FR-008: an approved professional sees the name of a member whose grant
// they accepted and the member has not confirmed. The grant policy still hides
// those rows, so this function returns only the id and the member name.

const professionalScope = "NULLIF(current_setting('app.professional_id', true), '')::uuid";

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `CREATE OR REPLACE FUNCTION professional_waiting_grants()
         RETURNS TABLE (id uuid, member_name text)
         LANGUAGE sql STABLE SECURITY DEFINER
         SET search_path = public
         AS $$
           SELECT g.id, g.member_name
             FROM nutrition_grants g
             JOIN professional_accounts p ON p.id = g.professional_id
            WHERE p.id = ${professionalScope}
              AND p.status = 'approved'
              AND g.accepted_at IS NOT NULL
              AND g.confirmed_at IS NULL
              AND g.ended_at IS NULL
            ORDER BY g.member_name, g.id
         $$`,
    );
    await context.sequelize.query(
      'REVOKE ALL ON FUNCTION professional_waiting_grants() FROM PUBLIC',
    );
    await context.sequelize.query(
      'GRANT EXECUTE ON FUNCTION professional_waiting_grants() TO app_professional',
    );
  },

  async down({ context }) {
    await context.sequelize.query('DROP FUNCTION IF EXISTS professional_waiting_grants()');
  },
};
