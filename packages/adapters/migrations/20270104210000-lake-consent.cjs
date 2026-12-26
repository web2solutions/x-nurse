// 034/FR-012–014. The product exposes only a live sealed projection. No copy
// survives withdrawal or a cascading member deletion. No collector role grants.
module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'ALTER TABLE profiles ADD COLUMN lake_consent boolean NOT NULL DEFAULT false',
    );
    await context.sequelize.query(
      `CREATE VIEW lake_member_projection WITH (security_invoker = true) AS
         SELECT member_id, sealed FROM profiles
         WHERE lake_consent AND sealed IS NOT NULL`,
    );
    await context.sequelize.query('GRANT SELECT ON lake_member_projection TO app_customer');
  },
  async down({ context }) {
    await context.sequelize.query('DROP VIEW lake_member_projection');
    await context.sequelize.query('ALTER TABLE profiles DROP COLUMN lake_consent');
  },
};
