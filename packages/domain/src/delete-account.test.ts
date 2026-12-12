import { describe, expect, it } from 'bun:test';
import { deleteAccount, oldestRemainingAccount } from './delete-account';

describe('delete account', () => {
  it('passes the group to the oldest remaining account and removes that account files', () => {
    const older = new Date('2026-01-01T00:00:00.000Z');
    const newer = new Date('2026-06-01T00:00:00.000Z');
    const result = deleteAccount({
      accountId: 'account-new',
      members: [
        { memberId: 'member-new', accountId: 'account-new', createdAt: newer },
        { memberId: 'member-old', accountId: 'account-old', createdAt: older },
      ],
      files: [
        { ownerId: 'account-new', path: 'new.jpg' },
        { ownerId: 'account-old', path: 'old.jpg' },
      ],
    });
    expect(result).toEqual({
      ownerId: 'account-old',
      files: [{ ownerId: 'account-old', path: 'old.jpg' }],
      deletedGroup: false,
    });
    expect(oldestRemainingAccount([])).toBeNull();
    const sole = deleteAccount({
      accountId: 'account-old',
      members: [{ memberId: 'member-old', accountId: 'account-old', createdAt: older }],
      files: [{ ownerId: 'account-old', path: 'old.jpg' }],
    });
    expect(sole).toEqual({ ownerId: null, files: [], deletedGroup: true });
    const picked = oldestRemainingAccount([
      { memberId: 'member-new', accountId: 'account-new', createdAt: newer },
      { memberId: 'member-old', accountId: 'account-old', createdAt: older },
    ]);
    expect(picked?.accountId).toBe('account-old');
  });
});
