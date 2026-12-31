// 034/FR-012, decision 0084: bind one local database to one private filesystem authority.
// This singleton carries no member identity, health field or ciphertext.
module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      `CREATE TABLE lake_customer_custody (
         singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
         identity uuid NOT NULL
       )`,
    );
    await context.sequelize.query(
      'GRANT SELECT, INSERT ON lake_customer_custody TO app_customer',
    );
    await context.sequelize.query(
      'GRANT SELECT ON lake_customer_custody TO app_operator, app_api',
    );
  },
  async down({ context }) {
    await context.sequelize.query('DROP TABLE lake_customer_custody');
  },
};
