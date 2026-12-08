// T-104 (XNU-98, 001/FR-002, AC-002.1, NFR-001, decision 0012): one profile per
// member, and the one place the profile's health fields live. Weight, height, biological sex,
// date of birth, goals, and health notes are sealed together by the API with the health-field
// key ring (HEALTH_FIELD_KEYS, HealthFieldVault, 002/T-114) before they reach `sealed`; the
// master keys never reach the database. The display name stays on members.name.
//
// Rows are private to the member's own account, as member_profiles was (008/FR-015 pattern):
// the policy needs the group and an account that owns the member, so another member of the
// same group reads nothing, not even ciphertext.
//
// Nutrition read sex, birth day, height, and activity from the plaintext member_profiles table
// (008/T-101). It now reads them from this sealed profile, so member_profiles is dropped. Its
// rows are pre-launch development data; SQL cannot seal them because the keys never reach the
// database, so the cutover drops them rather than carry plaintext health data along. The down
// migration recreates the empty member_profiles table with its account policy.
//
// accept_invitation is replaced so that an account's profile moves with it to the member it
// becomes, before the old group's members are deleted (decision 0011).

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";
const groupScope = "NULLIF(current_setting('app.group_id', true), '')::uuid";

const ownPolicy = [
  'GRANT SELECT, INSERT, UPDATE, DELETE ON profiles TO app_customer',
  'ALTER TABLE profiles ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE profiles FORCE ROW LEVEL SECURITY',
  `CREATE POLICY profiles_own ON profiles TO app_customer
     USING (group_id = ${groupScope} AND EXISTS (
       SELECT 1 FROM members m WHERE m.id = profiles.member_id AND m.account_id = ${accountScope}))
     WITH CHECK (group_id = ${groupScope} AND EXISTS (
       SELECT 1 FROM members m WHERE m.id = profiles.member_id AND m.account_id = ${accountScope}))`,
];

/** The nutrition slice this migration replaces, recreated empty by the down migration. */
const memberProfiles = [
  `CREATE TABLE member_profiles (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     biological_sex text CHECK (biological_sex IN ('male', 'female', 'other')),
     birth_day date,
     height_cm numeric(6,2) CHECK (height_cm > 0 AND height_cm <= 300),
     activity text CHECK (activity IN ('sedentary', 'moderate', 'active', 'athlete'))
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON member_profiles TO app_customer',
  'ALTER TABLE member_profiles ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE member_profiles FORCE ROW LEVEL SECURITY',
  `CREATE POLICY member_profiles_account ON member_profiles TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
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
     sealed text,
     updated_at timestamptz NOT NULL
   )`,
  ...ownPolicy,
  acceptInvitation(true),
  'DROP TABLE member_profiles',
];

const undo = [
  acceptInvitation(false),
  'DROP TABLE profiles',
  ...memberProfiles,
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
