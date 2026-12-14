import { describe, expect, it } from 'bun:test';
import { memberClose } from './member-close';

describe('member close', () => {
  it('closes a member without an account', () => {
    expect(memberClose({ memberId: 'member-1', accountId: null }))
      .toEqual({ status: 'closable' });
  });

  it('refuses a member with an account, who closes the account instead', () => {
    expect(memberClose({ memberId: 'member-1', accountId: 'account-1' }))
      .toEqual({ status: 'refused', reason: 'member_has_account' });
  });
});
