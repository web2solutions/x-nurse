import { deleteAccount, type OwnedMember, type StoredFile } from '@x-nurse/domain';

export const accountScreen = 'account' as const;

export function removeAccount(
  accountId: string,
  members: readonly OwnedMember[],
  files: readonly StoredFile[],
): { screen: typeof accountScreen; ownerId: string | null; deletedGroup: boolean } {
  const result = deleteAccount({ accountId, members, files });
  return { screen: accountScreen, ownerId: result.ownerId, deletedGroup: result.deletedGroup };
}
