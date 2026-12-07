// T-106 (XNU-56, 001/FR-004, AC-004.1, decision 0011): the group's members and the single-use
// invitation. Every account gets its owner member; protocols.member_id moves from the account id
// to that member. Members and invitations sit behind the group row-level security policy that
// 20261129120000-unit-of-work set for the other group tables.
// Accepting an invitation reads across groups (the token belongs to the inviting group), so it
// runs in accept_invitation, a function that runs as its owner, like member_by_follow_code; only
// app_auth may call it.

const groupPolicy = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
  `CREATE POLICY ${table}_group ON ${table}
     USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
     WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)`,
];

const statements = [
  `CREATE TABLE members (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
     role text NOT NULL CHECK (role IN ('owner', 'dependent', 'partner', 'child')),
     notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
     active boolean NOT NULL DEFAULT true,
     account_id uuid UNIQUE REFERENCES accounts (id) ON DELETE SET NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  'CREATE UNIQUE INDEX members_one_owner ON members (group_id) WHERE role = \'owner\'',
  ...groupPolicy('members'),
  'GRANT SELECT, INSERT ON members TO app_auth',
  'CREATE POLICY members_auth ON members TO app_auth USING (true) WITH CHECK (true)',

  // Every existing account becomes its group's owner member, named after its e-mail.
  `INSERT INTO members (id, group_id, name, role, account_id)
     SELECT DISTINCT ON (a.group_id) gen_random_uuid(), a.group_id,
       left(split_part(a.email, '@', 1), 80), 'owner', a.id
     FROM accounts a ORDER BY a.group_id, a.id`,
  `UPDATE protocols p SET member_id = m.id
     FROM members m WHERE m.account_id = p.member_id`,
  `UPDATE protocols p SET member_id = NULL
     WHERE member_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM members m WHERE m.id = p.member_id)`,
  `ALTER TABLE protocols
     ADD CONSTRAINT protocols_member FOREIGN KEY (member_id) REFERENCES members (id)`,

  `CREATE TABLE invitations (
     id uuid PRIMARY KEY,
     group_id uuid NOT NULL REFERENCES groups (id),
     member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
     token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
     created_at timestamptz NOT NULL,
     expires_at timestamptz NOT NULL,
     revoked_at timestamptz,
     accepted_at timestamptz,
     accepted_account_id uuid REFERENCES accounts (id) ON DELETE SET NULL
   )`,
  ...groupPolicy('invitations'),

  // One call accepts: valid token, member still without an account, and an accepting account
  // whose own group holds nothing but its owner member (decision 0011).
  `CREATE FUNCTION accept_invitation(hash text, account uuid, at timestamptz) RETURNS text
     LANGUAGE plpgsql VOLATILE SECURITY DEFINER
     SET search_path = public
     AS $$
     DECLARE
       invite invitations%ROWTYPE;
       target members%ROWTYPE;
       own_group uuid;
     BEGIN
       SELECT * INTO invite FROM invitations WHERE token_hash = hash FOR UPDATE;
       IF NOT FOUND OR invite.revoked_at IS NOT NULL OR invite.accepted_at IS NOT NULL
          OR invite.expires_at <= at THEN
         RETURN 'invalid';
       END IF;
       SELECT * INTO target FROM members WHERE id = invite.member_id FOR UPDATE;
       IF target.account_id IS NOT NULL OR NOT target.active THEN
         RETURN 'invalid';
       END IF;
       SELECT group_id INTO own_group FROM accounts WHERE id = account FOR UPDATE;
       IF own_group IS NULL THEN
         RETURN 'invalid';
       END IF;
       IF own_group = invite.group_id THEN
         RETURN 'same_group';
       END IF;
       IF EXISTS (SELECT 1 FROM inventory_items WHERE group_id = own_group)
          OR EXISTS (SELECT 1 FROM protocols WHERE group_id = own_group)
          OR EXISTS (SELECT 1 FROM members WHERE group_id = own_group AND account_id IS DISTINCT FROM account) THEN
         RETURN 'account_has_data';
       END IF;
       DELETE FROM invitations WHERE group_id = own_group;
       DELETE FROM members WHERE group_id = own_group;
       UPDATE accounts SET group_id = invite.group_id WHERE id = account;
       UPDATE members SET account_id = account WHERE id = target.id;
       UPDATE invitations SET accepted_at = at, accepted_account_id = account WHERE id = invite.id;
       RETURN 'accepted';
     END
     $$`,
  'REVOKE ALL ON FUNCTION accept_invitation(text, uuid, timestamptz) FROM PUBLIC',
  'GRANT EXECUTE ON FUNCTION accept_invitation(text, uuid, timestamptz) TO app_auth',
];

const undo = [
  'DROP FUNCTION accept_invitation(text, uuid, timestamptz)',
  'DROP TABLE invitations',
  'ALTER TABLE protocols DROP CONSTRAINT protocols_member',
  `UPDATE protocols p SET member_id = m.account_id
     FROM members m WHERE m.id = p.member_id`,
  'DROP TABLE members',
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
