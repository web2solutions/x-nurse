import { describe, expect, it } from 'bun:test';
import { acceptMemberInvite, readOwnInventory } from './members';

describe('members', () => {
  it('uses an invitation once and hides the owner inventory from a linked member', async () => {
    const first = await acceptMemberInvite(
      { id: 'invite-1', status: 'open' },
      { memberId: 'member-2', accountId: 'account-2' },
      'en',
    );
    expect(first.linked).toEqual({
      invitationId: 'invite-1',
      memberId: 'member-2',
      accountId: 'account-2',
    });
    const again = await acceptMemberInvite(
      { id: 'invite-1', status: 'used' },
      { memberId: 'member-3', accountId: 'account-3' },
      'en',
    );
    expect(again.linked).toBeNull();
    expect(again.code).toBe('invitation_closed');

    const hidden = await readOwnInventory('account-2', 'account-1', 'item-1', 'en');
    expect(hidden).toEqual({ visible: false, code: 'outside_member' });
    const own = await readOwnInventory('account-2', 'account-2', 'dose-2', 'en');
    expect(own.visible).toBe(true);
  });
});
