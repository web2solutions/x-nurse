// 040/AC-008.4, decision 0068: the Data screen of the server panel enters as a visitor, and a visitor
// role reads the active links, because a link opens without an account. Who has a link may open it, so
// the login of that screen reads none. `session_user` stays the same after SET ROLE, and the policy
// names no role, so a copy of the database opens on a server that does not have that login.

const tables = ['calendar_tokens', 'protocol_links'];

module.exports = {
  async up({ context }) {
    await context.sequelize.query(tables.map((table) => (
      `CREATE POLICY ${table}_not_in_panel ON ${table} AS RESTRICTIVE FOR SELECT
         USING (session_user <> 'xnurse-viewer');`)).join('\n'));
  },
  async down({ context }) {
    await context.sequelize.query(tables.map((table) => (
      `DROP POLICY ${table}_not_in_panel ON ${table};`)).join('\n'));
  },
};
