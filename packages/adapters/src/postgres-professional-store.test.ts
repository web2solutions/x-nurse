import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresProfessionalStore from './postgres-professional-store';

const groupId = '11111111-1111-4111-8111-111111111111';
const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const professionalId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const otherId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const customerHash = 'customer-password-hash';
const legacyHash = 'obsolete-professional-password-hash';
const now = new Date('2026-12-28T12:00:00Z');
const later = new Date('2026-12-29T12:00:00Z');
const registration = {
  name: 'Clara', council: 'CRN', region: 'BR', registration: '12345',
};

describe('021/FR-020 professional directory uses customer credentials only', () => {
  let database: Sequelize;
  let store: PostgresProfessionalStore;

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    store = new PostgresProfessionalStore(database);
    await database.query(
      `INSERT INTO groups (id, group_id, time_zone)
       VALUES (:groupId, :groupId, 'America/Sao_Paulo')`,
      { replacements: { groupId } },
    );
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
       VALUES (:accountId, :groupId, 'nutri@example.com', 'America/Sao_Paulo', :now)`,
      { replacements: { accountId, groupId, now } },
    );
    await database.query(
      `INSERT INTO account_credentials (account_id, password_hash)
       VALUES (:accountId, :customerHash)`,
      { replacements: { accountId, customerHash } },
    );
    await database.query(
      `INSERT INTO professional_accounts
         (id, email, name, council, region, registration, status, created_at, password_hash,
          account_id, totp_secret_sealed)
       VALUES
         (:professionalId, 'nutri@example.com', :name, :council, :region, :registration,
          'approved', :now, :legacyHash, :accountId, 'legacy-secret'),
         (:otherId, 'other@example.com', 'Davi', 'CRN', 'BR', '54321', 'pending', :now,
          :legacyHash, NULL, NULL)`,
      {
        replacements: {
          professionalId, otherId, accountId, ...registration, now, legacyHash,
        },
      },
    );
  }, 60_000);

  afterAll(async () => {
    await database.close();
  });

  it('021/FR-020 checks the customer password and never falls back to a legacy hash', async () => {
    expect(await store.passwordHash(professionalId)).toBe(customerHash);
    expect(await store.passwordHash(otherId)).toBeNull();
    expect(await store.passwordHash('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee')).toBeNull();
    await database.query('DELETE FROM account_credentials WHERE account_id = :accountId', {
      replacements: { accountId },
    });
    try {
      expect(await store.passwordHash(professionalId)).toBeNull();
    } finally {
      await database.query(
        'INSERT INTO account_credentials (account_id, password_hash) VALUES (:accountId, :customerHash)',
        { replacements: { accountId, customerHash } },
      );
    }
  });

  it('021/AC-020.1 refuses legacy password and second-factor writes even on an old row', async () => {
    expect(await store.saveLink('other@example.com', 'a'.repeat(64), later)).toBe(true);
    expect(await store.setPassword('a'.repeat(64), 'replacement-hash', now)).toBe(false);
    expect(await store.resetSecondFactor(professionalId, now)).toBe(false);
    const [rows] = await database.query(
      `SELECT password_hash, totp_secret_sealed FROM professional_accounts
       WHERE id = :professionalId`,
      { replacements: { professionalId } },
    );
    expect(rows).toEqual([{ password_hash: legacyHash, totp_secret_sealed: 'legacy-secret' }]);
    expect(await store.passwordHash(professionalId)).toBe(customerHash);
  });

  it('021/FR-021 preserves invitation links and linked registration checks', async () => {
    expect(await store.findByEmail('nutri@example.com')).toMatchObject({ id: professionalId });
    expect(await store.findByEmail('missing@example.com')).toBeNull();
    expect(await store.saveLink('missing@example.com', 'b'.repeat(64), later)).toBe(false);
    expect(await store.resendInvitation('other@example.com', 'c'.repeat(64), later)).toBe(true);
    expect(await store.resendInvitation('nutri@example.com', 'd'.repeat(64), later)).toBe(false);
    expect(await store.revokeInvitation('other@example.com')).toBe(true);
    expect(await store.revokeInvitation('missing@example.com')).toBe(false);
    expect(await store.requestForAccount({
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      accountId,
      email: 'nutri@example.com',
      ...registration,
      now,
    })).toBe('taken');
    expect(await store.list('approved')).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: professionalId, email: 'nutri@example.com' }),
    ]));
    expect(await store.list(null)).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: professionalId }),
    ]));
  });
});
