// The API login must hold no customer or operator privilege until a request switches role
// (withGroup runs SET LOCAL ROLE app_customer). app_api keeps the right to SET ROLE into both,
// but no longer inherits their privileges, so a query outside withGroup is refused.

module.exports = {
  async up({ context }) {
    await context.sequelize.query('ALTER ROLE app_api NOINHERIT');
    await context.sequelize.query('GRANT app_customer, app_operator TO app_api WITH INHERIT FALSE');
  },

  async down({ context }) {
    await context.sequelize.query('GRANT app_customer, app_operator TO app_api WITH INHERIT TRUE');
    await context.sequelize.query('ALTER ROLE app_api INHERIT');
  },
};
