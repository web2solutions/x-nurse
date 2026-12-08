import { deleteAccount, type OwnedMember } from '@x-nurse/domain';

export interface AccountDirectory {
  membersOfAccount(accountId: string): Promise<{ groupId: string; members: OwnedMember[] } | null>;
  apply(input: {
    groupId: string;
    accountId: string;
    ownerAccountId: string | null;
    deletedGroup: boolean;
    actorId: string;
  }): Promise<'ok' | 'conflict'>;
}

/**
 * Closes the account through the directory (002/FR-017, XNU-118).
 * Training and nutrition leave with the account. The group passes to the oldest
 * remaining account. The last account takes the group with it.
 */
export default class CloseAccount {
  readonly #directory: AccountDirectory;

  constructor(directory: AccountDirectory) {
    this.#directory = directory;
  }

  async close(accountId: string, actorId: string): Promise<
  | { status: 'ok'; deletedGroup: boolean; ownerAccountId: string | null }
  | { status: 'not_found' }
  | { status: 'refused'; reason: 'conflict' }
  > {
    const loaded = await this.#directory.membersOfAccount(accountId);
    if (loaded === null) {
      return { status: 'not_found' };
    }
    const decision = deleteAccount({ accountId, members: loaded.members, files: [] });
    const applied = await this.#directory.apply({
      groupId: loaded.groupId,
      accountId,
      ownerAccountId: decision.ownerId,
      deletedGroup: decision.deletedGroup,
      actorId,
    });
    if (applied === 'conflict') {
      return { status: 'refused', reason: 'conflict' };
    }
    return {
      status: 'ok',
      deletedGroup: decision.deletedGroup,
      ownerAccountId: decision.ownerId,
    };
  }
}
