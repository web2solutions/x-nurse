// Identity-pair rename needs DELETE, and in-flight email-change tokens keep
// the pending address when intended_email was added later
// (003/FR-031; 002/FR-029).

module.exports = {
  async up({ context }) {
    await context.sequelize.query(
      'GRANT DELETE ON catalog_identity_pairs TO app_operator',
    );
    await context.sequelize.query(
      `UPDATE account_tokens AS token
          SET intended_email = account.pending_email
         FROM accounts AS account
        WHERE token.account_id = account.id
          AND token.kind = 'email_change'
          AND token.intended_email IS NULL
          AND account.pending_email IS NOT NULL`,
    );
  },

  async down({ context }) {
    await context.sequelize.query(
      'REVOKE DELETE ON catalog_identity_pairs FROM app_operator',
    );
  },
};
