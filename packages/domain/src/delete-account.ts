export type OwnedMember = {
  memberId: string;
  accountId: string;
  createdAt: Date;
};

export type StoredFile = {
  ownerId: string;
  path: string;
};

export function oldestRemainingAccount(members: readonly OwnedMember[]): OwnedMember | null {
  if (members.length === 0) {
    return null;
  }
  return members.reduce((best, member) => (
    member.createdAt < best.createdAt ? member : best
  ));
}

export function deleteAccount(input: {
  accountId: string;
  members: readonly OwnedMember[];
  files: readonly StoredFile[];
}): { ownerId: string | null; files: StoredFile[]; deletedGroup: boolean } {
  const remaining = input.members.filter((member) => member.accountId !== input.accountId);
  const files = input.files.filter((file) => file.ownerId !== input.accountId);
  const oldest = oldestRemainingAccount(remaining);
  if (!oldest) {
    return { ownerId: null, files: [], deletedGroup: true };
  }
  return { ownerId: oldest.accountId, files: [...files], deletedGroup: false };
}
