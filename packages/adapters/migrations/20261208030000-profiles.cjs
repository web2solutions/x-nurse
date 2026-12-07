// T-104 (XNU-98, 001/FR-002, AC-002.1, NFR-001, decision 0012): one profile per member. The
// health fields (weight, height, biological sex, date of birth, goals, health notes) are sealed
// by the API with the envelope before they reach this table; `sealed` holds only ciphertext and
// `wrapped_key` the profile's data key wrapped by HEALTH_DATA_KEY. The display name stays on
// members.name. Profiles sit behind the same group row-level security as members.
// accept_invitation is replaced so that an account's profile moves with it to the member it
// becomes, before the old group's members are deleted (decision 0011).

const groupPolicy = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
  `CREATE POLICY ${table}_group ON ${table}
     USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
     WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)`,
];

/** The function body; `moveProfile` adds the profile move of this migration. */
const acceptInvitation = (moveProfile) => `CREATE OR REPLACE FUNCTION accept_invitation(hash text, account uuid, at timestamptz) RETURNS text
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
       END IF;${moveProfile ? `
       IF EXISTS (SELECT 1 FROM profiles p JOIN members m ON m.id = p.member_id
                  WHERE m.group_id = own_group AND m.account_id = account) THEN
         DELETE FROM profiles WHERE member_id = target.id;
         UPDATE profiles SET member_id = target.id, group_id = invite.group_id
           WHERE member_id = (SELECT id FROM members WHERE group_id = own_group AND account_id = account);
       END IF;` : ''}
       DELETE FROM invitations WHERE group_id = own_group;
       DELETE FROM members WHERE group_id = own_group;
       UPDATE accounts SET group_id = invite.group_id WHERE id = account;
       UPDATE members SET account_id = account WHERE id = target.id;
       UPDATE invitations SET accepted_at = at, accepted_account_id = account WHERE id = invite.id;
       RETURN 'accepted';
     END
     $$`;

const statements = [
  `CREATE TABLE profiles (
     member_id uuid PRIMARY KEY REFERENCES members (id) ON DELETE CASCADE,
     group_id uuid NOT NULL REFERENCES groups (id),
     contact_email text CHECK (char_length(contact_email) <= 254),
     mobile_phone text CHECK (char_length(mobile_phone) <= 30),
     activity_level text CHECK (activity_level IN ('sedentary', 'moderate', 'active', 'athlete')),
     training_type text CHECK (training_type IN ('weight_training', 'cardio', 'mixed', 'none')),
     wrapped_key text NOT NULL,
     sealed jsonb NOT NULL,
     updated_at timestamptz NOT NULL
   )`,
  ...groupPolicy('profiles'),
  acceptInvitation(true),
];

const undo = [
  acceptInvitation(false),
  'DROP TABLE profiles',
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
