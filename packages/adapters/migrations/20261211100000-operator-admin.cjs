// Operator administration (003/FR-004, AC-004.1, decision 0019 item 9).
//
// A super admin invites an operator by e-mail. The invited row has no password yet: it holds
// the hash of a single-use invite token and its expiry, and the operator sets the password
// through the invite link. A row always has a password or a pending invite.
//
// The last active super admin cannot lose the role or be deactivated. A trigger enforces it for
// the API and for the owner tool alike, and only when the statement removed the last one, so a
// database that never had a super admin (a test database) is not blocked. The BEFORE trigger
// takes a transaction-level advisory lock, so two concurrent changes run one after the other and
// the AFTER check of the second sees the first.

const statements = [
  'ALTER TABLE operators ALTER COLUMN password_hash DROP NOT NULL',
  'ALTER TABLE operators ADD COLUMN invite_token_hash text UNIQUE',
  'ALTER TABLE operators ADD COLUMN invite_expires_at timestamptz',
  `ALTER TABLE operators ADD CONSTRAINT operators_password_or_invite
     CHECK (password_hash IS NOT NULL OR invite_token_hash IS NOT NULL)`,
  `ALTER TABLE operators ADD CONSTRAINT operators_invite_expiry
     CHECK ((invite_token_hash IS NULL) = (invite_expires_at IS NULL))`,
  `CREATE FUNCTION operators_lock_super_admins() RETURNS trigger
     LANGUAGE plpgsql AS $$
   BEGIN
     PERFORM pg_advisory_xact_lock(hashtext('operators.super_admin'));
     RETURN NULL;
   END $$`,
  `CREATE FUNCTION operators_keep_super_admin() RETURNS trigger
     LANGUAGE plpgsql AS $$
   BEGIN
     IF EXISTS (
          SELECT 1 FROM old_rows
          WHERE 'super admin' = ANY (roles) AND disabled_at IS NULL AND password_hash IS NOT NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM operators
          WHERE 'super admin' = ANY (roles) AND disabled_at IS NULL AND password_hash IS NOT NULL
        ) THEN
       RAISE EXCEPTION 'last_super_admin' USING ERRCODE = 'P0001';
     END IF;
     RETURN NULL;
   END $$`,
  `CREATE TRIGGER operators_lock_super_admins BEFORE UPDATE OR DELETE ON operators
     FOR EACH STATEMENT EXECUTE FUNCTION operators_lock_super_admins()`,
  `CREATE TRIGGER operators_keep_super_admin_update AFTER UPDATE ON operators
     REFERENCING OLD TABLE AS old_rows
     FOR EACH STATEMENT EXECUTE FUNCTION operators_keep_super_admin()`,
  `CREATE TRIGGER operators_keep_super_admin_delete AFTER DELETE ON operators
     REFERENCING OLD TABLE AS old_rows
     FOR EACH STATEMENT EXECUTE FUNCTION operators_keep_super_admin()`,
  'GRANT INSERT ON operators TO app_auth',
  `GRANT UPDATE (password_hash, roles, disabled_at, invite_token_hash, invite_expires_at)
     ON operators TO app_auth`,
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    const undo = [
      'DROP TRIGGER operators_keep_super_admin_delete ON operators',
      'DROP TRIGGER operators_keep_super_admin_update ON operators',
      'DROP TRIGGER operators_lock_super_admins ON operators',
      'DROP FUNCTION operators_keep_super_admin()',
      'DROP FUNCTION operators_lock_super_admins()',
      'REVOKE INSERT ON operators FROM app_auth',
      `REVOKE UPDATE (password_hash, roles, disabled_at, invite_token_hash, invite_expires_at)
         ON operators FROM app_auth`,
      'DELETE FROM operators WHERE password_hash IS NULL',
      'ALTER TABLE operators DROP CONSTRAINT operators_invite_expiry',
      'ALTER TABLE operators DROP CONSTRAINT operators_password_or_invite',
      'ALTER TABLE operators DROP COLUMN invite_expires_at',
      'ALTER TABLE operators DROP COLUMN invite_token_hash',
      'ALTER TABLE operators ALTER COLUMN password_hash SET NOT NULL',
    ];
    await undo.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },
};
