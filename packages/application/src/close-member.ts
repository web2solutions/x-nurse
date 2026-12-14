import { memberClose } from '@x-nurse/domain';

export interface MemberCloseDirectory {
  /** The member and their group, when the member exists. */
  memberWithGroup(memberId: string): Promise<
  { groupId: string; accountId: string | null } | null
  >;
  /** Removes the member's cycles and doses, then the member row (001/NFR-002). */
  remove(input: { groupId: string; memberId: string; actorId: string }): Promise<'ok' | 'conflict'>;
}

/**
 * Closes one member of a group on request (001/NFR-002, 002/FR-017, XNU-153). The member's
 * cycles and doses go with the member; their profiles and reveals cascade on the member row.
 * A member with an account is refused: that person closes the account, which hands the group
 * over or removes it.
 */
export default class CloseMember {
  readonly #directory: MemberCloseDirectory;

  constructor(directory: MemberCloseDirectory) {
    this.#directory = directory;
  }

  async close(
    memberId: string,
    actorId: string,
  ): Promise<
    | { status: 'ok' }
    | { status: 'not_found' }
    | { status: 'refused'; reason: 'member_has_account' | 'conflict' }
    > {
    const loaded = await this.#directory.memberWithGroup(memberId);
    if (loaded === null) {
      return { status: 'not_found' };
    }
    const decision = memberClose({ memberId, accountId: loaded.accountId });
    if (decision.status === 'refused') {
      return decision;
    }
    const applied = await this.#directory.remove({
      groupId: loaded.groupId,
      memberId,
      actorId,
    });
    return applied === 'ok' ? { status: 'ok' } : { status: 'refused', reason: 'conflict' };
  }
}
