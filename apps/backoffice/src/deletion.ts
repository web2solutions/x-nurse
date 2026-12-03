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

export function completeDeletion(input: {
  typed: string;
  email: string;
  accountId: string;
  members: MemberAccount[];
  accounts: string[];
  operatorId: string;
  reason: string;
}): {
    deleted: boolean;
    accounts: string[];
    audit: { who: string; why: string } | null;
  } {
  const result = deleteByTypedEmail(input);
  if (!result.deleted) {
    return { deleted: false, accounts: input.accounts, audit: null };
  }
  return {
    deleted: true,
    accounts: input.accounts.filter((email) => email !== input.email),
    audit: { who: input.operatorId, why: input.reason },
  };
}
