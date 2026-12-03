import { deleteAccount } from '@x-nurse/domain';

export type MemberAccount = {
  memberId: string;
  accountId: string;
  createdAt: Date;
};

export const deletionPrompt = 'email';

export function deleteByTypedEmail(input: {
  typed: string;
  email: string;
  accountId: string;
  members: MemberAccount[];
}): {
    deleted: boolean;
    code: string | null;
    ownerId: string | null;
    deletedGroup: boolean;
  } {
  if (input.typed !== input.email) {
    return {
      deleted: false,
      code: 'confirmation_mismatch',
      ownerId: null,
      deletedGroup: false,
    };
  }
  const result = deleteAccount({
    accountId: input.accountId,
    members: input.members,
    files: [],
  });
  return {
    deleted: true,
    code: null,
    ownerId: result.ownerId,
    deletedGroup: result.deletedGroup,
  };
}
