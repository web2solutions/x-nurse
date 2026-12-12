import { describe, expect, it } from 'bun:test';
import { removeAccount } from './delete-screen';

describe('delete account', () => {
  it('passes the group to the oldest remaining account', () => {
    const result = removeAccount(
      'account-new',
      [
        { memberId: 'member-new', accountId: 'account-new', createdAt: new Date('2026-06-01') },
        { memberId: 'member-old', accountId: 'account-old', createdAt: new Date('2026-01-01') },
      ],
      [
        { ownerId: 'account-new', path: 'new.jpg' },
        { ownerId: 'account-old', path: 'old.jpg' },
      ],
    );
    expect(result).toEqual({
      screen: 'account',
      ownerId: 'account-old',
      deletedGroup: false,
    });
  });
});
