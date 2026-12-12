import { describe, expect, it } from 'bun:test';
import { completeDeletion, deleteByTypedEmail } from './deletion';

describe('account deletion', () => {
  it('asks for the e-mail and passes the group to the oldest account', () => {
    const members = [
      {
        memberId: 'new',
        accountId: 'account-new',
        createdAt: new Date('2026-06-01T00:00:00.000Z'),
      },
      {
        memberId: 'old',
        accountId: 'account-old',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ];
    expect(deleteByTypedEmail({
      typed: 'wrong@example.com',
      email: 'new@example.com',
      accountId: 'account-new',
      members,
    }).code).toBe('confirmation_mismatch');
    expect(deleteByTypedEmail({
      typed: 'new@example.com',
      email: 'new@example.com',
      accountId: 'account-new',
      members,
    })).toEqual({
      deleted: true,
      code: null,
      ownerId: 'account-old',
      deletedGroup: false,
    });
    expect(completeDeletion({
      typed: 'new@example.com',
      email: 'new@example.com',
      accountId: 'account-new',
      members,
      accounts: ['new@example.com', 'old@example.com'],
      operatorId: 'support-1',
      reason: 'customer asked',
    })).toEqual({
      deleted: true,
      accounts: ['old@example.com'],
      audit: { who: 'support-1', why: 'customer asked' },
    });
    expect(completeDeletion({
      typed: 'wrong@example.com',
      email: 'new@example.com',
      accountId: 'account-new',
      members,
      accounts: ['new@example.com'],
      operatorId: 'support-1',
      reason: 'customer asked',
    }).deleted).toBe(false);
  });
});
