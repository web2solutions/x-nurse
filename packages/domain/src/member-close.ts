export type MemberCloseTarget = {
  memberId: string;
  /** Null while the member has no account of their own (decision 0011). */
  accountId: string | null;
};

export type MemberCloseDecision =
  | { status: 'closable' }
  | { status: 'refused'; reason: 'member_has_account' };

/**
 * Member deletion on request (001/NFR-002, 002/FR-017, XNU-153). Deleting a member removes that
 * member's doses and progress; a member with an account is refused, because that person closes
 * the account instead, which hands the group to the oldest remaining account or removes it.
 */
export function memberClose(target: MemberCloseTarget): MemberCloseDecision {
  if (target.accountId !== null) {
    return { status: 'refused', reason: 'member_has_account' };
  }
  return { status: 'closable' };
}
