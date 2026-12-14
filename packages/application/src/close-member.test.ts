import { describe, expect, it } from 'bun:test';
import CloseMember, { type MemberCloseDirectory } from './close-member';

/** An in-memory directory that records what the use case asked for. */
class FakeDirectory implements MemberCloseDirectory {
  member: { groupId: string; accountId: string | null } | null = {
    groupId: 'group-1', accountId: null,
  };

  removed: { groupId: string; memberId: string; actorId: string }[] = [];

  readonly searched: string[] = [];

  outcome: 'ok' | 'conflict' = 'ok';

  async memberWithGroup(memberId: string) {
    this.searched.push(memberId);
    return this.member;
  }

  async remove(input: { groupId: string; memberId: string; actorId: string }) {
    this.removed.push(input);
    return this.outcome;
  }
}

// XNU-153 (001/NFR-002, 002/FR-017): deleting one member removes that member's doses and
// progress; a member with an account is refused, because that person closes the account.
describe('close member (001/NFR-002, 002/FR-017, XNU-153)', () => {
  it('removes a member without an account, scoped to their group', async () => {
    const directory = new FakeDirectory();
    const result = await new CloseMember(directory).close('member-1', 'op-1');
    expect(result).toEqual({ status: 'ok' });
    expect(directory.searched).toEqual(['member-1']);
    expect(directory.removed).toEqual([{ groupId: 'group-1', memberId: 'member-1', actorId: 'op-1' }]);
  });

  it('answers not found when the member does not exist', async () => {
    const directory = new FakeDirectory();
    directory.member = null;
    await expect(new CloseMember(directory).close('member-x', 'op-1'))
      .resolves.toEqual({ status: 'not_found' });
    expect(directory.removed).toEqual([]);
  });

  it('refuses a member with an account: that person closes the account instead', async () => {
    const directory = new FakeDirectory();
    directory.member = { groupId: 'group-1', accountId: 'account-1' };
    await expect(new CloseMember(directory).close('member-1', 'op-1'))
      .resolves.toEqual({ status: 'refused', reason: 'member_has_account' });
    expect(directory.removed).toEqual([]);
  });

  it('answers refused when the removal no longer applies', async () => {
    const directory = new FakeDirectory();
    directory.outcome = 'conflict';
    await expect(new CloseMember(directory).close('member-1', 'op-1'))
      .resolves.toEqual({ status: 'refused', reason: 'conflict' });
  });
});
