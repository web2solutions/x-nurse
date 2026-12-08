// The API never connects as the database owner (ASVS V1.4, AGENTS.md section 9). app_api is the
// group role of the login the API uses: no superuser, no BYPASSRLS, so row-level security and
// every grant apply. It may switch to app_customer or app_operator per request, and it reads
// the migration table for the health check. The login itself is created from DATABASE_URL by
// `pnpm db:migrate` (ApiLogin), so its password never lives in a migration.

// Roles are cluster-wide, not per-database: a second database on the same server (the
// isolated e2e databases of XNU-135) already has them. Create only when missing.
async function roleExists(context, role) {
  const [rows] = await context.sequelize.query(
    'SELECT 1 FROM pg_roles WHERE rolname = :role',
    { replacements: { role } },
  );
  return rows.length > 0;
}

module.exports = {
  async up({ context }) {
    if (!(await roleExists(context, 'app_api'))) {
      await context.sequelize.query('CREATE ROLE app_api NOLOGIN NOSUPERUSER NOBYPASSRLS');
    }
    await context.sequelize.query('GRANT app_customer, app_operator TO app_api');
    await context.sequelize.query('GRANT SELECT ON "SequelizeMeta" TO app_api');
  },

  async down({ context }) {
    await context.sequelize.query('REVOKE SELECT ON "SequelizeMeta" FROM app_api');
    await context.sequelize.query('DROP ROLE IF EXISTS app_api');
  },
};
