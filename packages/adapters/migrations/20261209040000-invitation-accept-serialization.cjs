// XNU-96 (001/FR-004, AC-004.1, decision 0011 superseded in part by 0016): accepting an
// invitation serializes against concurrent writes into the accepting account's own group,
// and the emptied group row is removed.
//
// 1. Concurrency. accept_invitation checked account_has_data without locking the accepting
//    account's own groups row, so an item, protocol, or member inserted concurrently could
//    land after the check and stay in a group that ends with no account. accept_invitation
//    now takes FOR UPDATE on that groups row before the check, and the lock_group_for_insert
//    trigger (BEFORE INSERT on inventory_items, protocols, and members) refuses a group that
//    no longer exists and takes FOR SHARE on its row first. A committing accept therefore
//    deletes the group before the waiting inserter re-checks it (the insert fails), and a
//    committing inserter is seen by the accept's account_has_data check (the accept refuses).
//    No interleaving leaves rows in a group that has no account.
// 2. The emptied group. accept_invitation deletes the groups row once the account, members,
//    and invitations of the old group are gone and the profile moved; the trigger guarantee
//    means no new row can reference the deleted group. cleanupEmptyGroups removes group rows
//    that already have no account (rows emptied before this migration). Both keep the
//    invariant that no group row exists without an account.

/** accept_invitation with the XNU-96 lock and the emptied-group delete. */
const acceptInvitationSerialized = `CREATE OR REPLACE FUNCTION accept_invitation(hash text, account uuid, at timestamptz) RETURNS text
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
     -- XNU-96: serialize against inserts into the accepting account's own group; the
     -- lock_group_for_insert trigger takes FOR SHARE on this row on every insert.
     PERFORM 1 FROM groups WHERE id = own_group FOR UPDATE;
     IF EXISTS (SELECT 1 FROM inventory_items WHERE group_id = own_group)
        OR EXISTS (SELECT 1 FROM protocols WHERE group_id = own_group)
        OR EXISTS (SELECT 1 FROM members WHERE group_id = own_group AND account_id IS DISTINCT FROM account) THEN
       RETURN 'account_has_data';
     END IF;
     IF EXISTS (SELECT 1 FROM profiles p JOIN members m ON m.id = p.member_id
                WHERE m.group_id = own_group AND m.account_id = account) THEN
       DELETE FROM profiles WHERE member_id = target.id;
       UPDATE profiles SET member_id = target.id, group_id = invite.group_id
         WHERE member_id = (SELECT id FROM members WHERE group_id = own_group AND account_id = account);
     END IF;
     DELETE FROM invitations WHERE group_id = own_group;
     DELETE FROM members WHERE group_id = own_group;
     UPDATE accounts SET group_id = invite.group_id WHERE id = account;
     UPDATE members SET account_id = account WHERE id = target.id;
     UPDATE invitations SET accepted_at = at, accepted_account_id = account WHERE id = invite.id;
     -- XNU-96: the emptied group row goes away. Nothing references it anymore: items,
     -- protocols, and members were checked empty, the profile moved, invitations deleted.
     DELETE FROM groups WHERE id = own_group;
     RETURN 'accepted';
   END
   $$`;

/** The 20261209020000-profiles version, restored by the down migration. */
const acceptInvitationBefore = `CREATE OR REPLACE FUNCTION accept_invitation(hash text, account uuid, at timestamptz) RETURNS text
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
     IF EXISTS (SELECT 1 FROM profiles p JOIN members m ON m.id = p.member_id
                WHERE m.group_id = own_group AND m.account_id = account) THEN
       DELETE FROM profiles WHERE member_id = target.id;
       UPDATE profiles SET member_id = target.id, group_id = invite.group_id
         WHERE member_id = (SELECT id FROM members WHERE group_id = own_group AND account_id = account);
     END IF;
     DELETE FROM invitations WHERE group_id = own_group;
     DELETE FROM members WHERE group_id = own_group;
     UPDATE accounts SET group_id = invite.group_id WHERE id = account;
     UPDATE members SET account_id = account WHERE id = target.id;
     UPDATE invitations SET accepted_at = at, accepted_account_id = account WHERE id = invite.id;
     RETURN 'accepted';
   END
   $$`;

/**
 * Serializes every insert into a group-owned table against accept_invitation. SECURITY
 * DEFINER, like accept_invitation: the invoking app roles read groups through the group
 * policy (and app_auth sets no app.group_id at sign-up), so the existence check and the
 * FOR SHARE lock must run as the function owner, the only role that sees every group.
 */
const lockGroupForInsert = `CREATE FUNCTION lock_group_for_insert() RETURNS trigger
   LANGUAGE plpgsql SECURITY DEFINER
   SET search_path = public
   AS $$
   BEGIN
     IF NOT EXISTS (SELECT 1 FROM groups WHERE id = NEW.group_id) THEN
       RAISE EXCEPTION 'group % does not exist', NEW.group_id;
     END IF;
     PERFORM 1 FROM groups WHERE id = NEW.group_id FOR SHARE;
     RETURN NEW;
   END
   $$`;

/**
 * Removes group rows that no account belongs to. Only members, invitations, and profiles
 * reference groups, so the NOT EXISTS clauses both select the leftover rows and keep the
 * delete free of foreign-key violations.
 */
const cleanupEmptyGroups = `DELETE FROM groups g
   WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.group_id = g.id)
     AND NOT EXISTS (SELECT 1 FROM members m WHERE m.group_id = g.id)
     AND NOT EXISTS (SELECT 1 FROM invitations i WHERE i.group_id = g.id)
     AND NOT EXISTS (SELECT 1 FROM profiles p WHERE p.group_id = g.id)`;

const statements = [
  acceptInvitationSerialized,
  lockGroupForInsert,
  `CREATE TRIGGER inventory_items_lock_group BEFORE INSERT ON inventory_items
     FOR EACH ROW EXECUTE FUNCTION lock_group_for_insert()`,
  `CREATE TRIGGER protocols_lock_group BEFORE INSERT ON protocols
     FOR EACH ROW EXECUTE FUNCTION lock_group_for_insert()`,
  `CREATE TRIGGER members_lock_group BEFORE INSERT ON members
     FOR EACH ROW EXECUTE FUNCTION lock_group_for_insert()`,
  cleanupEmptyGroups,
];

const undo = [
  'DROP TRIGGER IF EXISTS members_lock_group ON members',
  'DROP TRIGGER IF EXISTS protocols_lock_group ON protocols',
  'DROP TRIGGER IF EXISTS inventory_items_lock_group ON inventory_items',
  'DROP FUNCTION IF EXISTS lock_group_for_insert()',
  acceptInvitationBefore,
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

  /** Exported for the PGlite test: apply the leftover cleanup to a seeded database. */
  cleanupEmptyGroups,
};
