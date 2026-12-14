// Member-only deletion requests (003/FR-013, 002/FR-017, 001/NFR-002; XNU-153). Support records
// the deletion of one member of the account's group; the account confirms by the same e-mailed
// link; support completes it by typing the member name. Completion removes the member's cycles
// and doses (their profiles and reveals already cascade on the member row); usage log entries
// stay, because they are the group's inventory record and ad-hoc entries carry no member link.
//
// - member_id points at the member while the request is open and is set null by the database
//   when the member row goes away; member_name stays until the request closes, so a confirmed
//   request still names its target. Closing clears member_name with the e-mail and the token
//   hash. Closed rows keep the reason and the operator audit, never the member identity.
// - A member with an account is refused by the use case: that person closes the account, which
//   hands the group over or removes it (001/NFR-002).
// - One open request per account: the account index stays, a member index joins it.
// - Support reads the group's members to record and follow a member request (FR-013):
//   20261211110000-health-reveals already lets app_operator read members (id, group_id, name,
//   role) through the members_operator policy; this migration adds the one more identity column
//   the deletion flow needs, account_id. notes stays sealed: health data never travels here.

const addColumns = [
  `ALTER TABLE deletion_requests
     ADD COLUMN member_id uuid REFERENCES members (id) ON DELETE SET NULL,
     ADD COLUMN member_name text CHECK (member_name IS NULL OR char_length(member_name) BETWEEN 1 AND 80)`,
];

const statements = [
  `ALTER TABLE deletion_requests ADD CONSTRAINT deletion_requests_closed_check
     CHECK (state NOT IN ('completed', 'cancelled', 'expired')
       OR (account_email IS NULL AND token_hash IS NULL AND member_name IS NULL))`,
  `CREATE UNIQUE INDEX deletion_requests_member_open ON deletion_requests (member_id)
     WHERE state IN ('pending_confirmation', 'confirmed')`,
  'GRANT SELECT (account_id) ON members TO app_operator',
];

const undo = [
  'REVOKE SELECT (account_id) ON members FROM app_operator',
  'DROP INDEX deletion_requests_member_open',
  'ALTER TABLE deletion_requests DROP CONSTRAINT deletion_requests_closed_check',
  `ALTER TABLE deletion_requests ADD CONSTRAINT deletion_requests_account_check
     CHECK (state NOT IN ('completed', 'cancelled', 'expired')
       OR (account_email IS NULL AND token_hash IS NULL))`,
  'ALTER TABLE deletion_requests DROP COLUMN member_name, DROP COLUMN member_id',
];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

// The original closing check was created without a name, so Postgres picked one that varies
// with column order; guessing it breaks the migration. Find the check by its definition —
// the only one guarding the cleared columns — and drop whatever it is called.
async function dropOriginalClosingCheck(sequelize) {
  const [rows] = await sequelize.query(
    `SELECT conname FROM pg_constraint
       WHERE conrelid = 'deletion_requests'::regclass AND contype = 'c'
         AND pg_get_constraintdef(oid) LIKE '%account_email IS NULL AND token_hash IS NULL%'`,
  );
  for (const row of rows) {
    await sequelize.query(`ALTER TABLE deletion_requests DROP CONSTRAINT "${row.conname}"`);
  }
}

module.exports = {
  async up({ context }) {
    await run(context, addColumns);
    await dropOriginalClosingCheck(context.sequelize);
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
  },
};
