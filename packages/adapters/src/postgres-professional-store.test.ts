import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresProfessionalStore from './postgres-professional-store';

const group = '11111111-1111-4111-8111-111111111111';
const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const professionalId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const otherId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const passwordHash = 'professional-store-hash';
const ticketHash = 'pending-ticket-hash';
const secretSealed = 'pending-secret-sealed';
const sessionHash = 'a'.repeat(64);
const now = new Date('2026-12-28T12:00:00Z');

describe('professional directory leftover session ports (021/FR-020)', () => {
  let database: Sequelize;
  let store: PostgresProfessionalStore;

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    store = new PostgresProfessionalStore(database);
    await database.query(
      `INSERT INTO groups (id, group_id, time_zone)
       VALUES ('${group}', '${group}', 'America/Sao_Paulo')`,
    );
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
       VALUES ('${accountId}', '${group}', 'a@example.com', 'America/Sao_Paulo', now())`,
    );
    await database.query(
      `INSERT INTO professional_accounts
         (id, email, name, council, region, registration, status, created_at, password_hash,
          account_id)
       VALUES
         ('${professionalId}', 'nutri@example.com', 'Clara', 'CRN', 'BR', '12345', 'approved',
          now(), '${passwordHash}', '${accountId}'),
         ('${otherId}', 'other@example.com', 'Davi', 'CRN', 'BR', '54321', 'pending', now(),
          NULL, NULL)`,
    );
    await database.query(
      `CREATE TABLE IF NOT EXISTS professional_trusted_devices (
         token_hash text PRIMARY KEY,
         professional_id uuid NOT NULL REFERENCES professional_accounts (id) ON DELETE CASCADE,
         created_at timestamptz NOT NULL,
         expires_at timestamptz NOT NULL
       )`,
    );
    await database.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON professional_trusted_devices TO app_auth',
    );
  }, 60_000);

  afterAll(async () => {
    await database.close();
  });

  it('finds, enrolls, and ends a leftover professional session', async () => {
    expect(await store.findByEmail('missing@example.com')).toBeNull();
    expect(await store.findByPendingTicket(ticketHash)).toBeNull();
    const found = await store.findById(professionalId);
    expect(found).toMatchObject({
      id: professionalId, email: 'nutri@example.com', passwordHash, roles: ['professional'],
    });
    expect(await store.findByEmail('nutri@example.com')).toMatchObject({ id: professionalId });

    await store.savePending(
      professionalId,
      secretSealed,
      ticketHash,
      new Date(now.getTime() + 60_000),
    );
    expect(await store.findByPendingTicket(ticketHash)).toMatchObject({ id: professionalId });
    expect(await store.enroll({
      operatorId: professionalId,
      ticketHash,
      secretSealed,
      step: 1,
      now,
    })).toBe(true);
    expect(await store.enroll({
      operatorId: professionalId,
      ticketHash,
      secretSealed,
      step: 2,
      now,
    })).toBe(false);
    expect(await store.useStep(professionalId, 2, secretSealed)).toBe(true);
    expect(await store.useStep(professionalId, 2, secretSealed)).toBe(false);

    const enrolled = await store.findById(professionalId);
    if (enrolled === null) {
      throw new Error('Missing professional after enroll.');
    }
    expect(await store.createSession(sessionHash, enrolled, now)).toBe(true);
    expect(await store.createSession(`${sessionHash}b`, {
      ...enrolled,
      passwordHash: 'wrong',
    }, now)).toBe(false);
    expect(await store.findSession(sessionHash)).toMatchObject({
      operatorId: professionalId, ended: false,
    });
    expect(await store.findSession('missing')).toBeNull();
    await store.touchSession(sessionHash, new Date(now.getTime() + 1_000));
    await store.endSession(sessionHash, new Date(now.getTime() + 2_000));
    expect(await store.findSession(sessionHash)).toMatchObject({ ended: true });
    await store.endAllSessions(professionalId, new Date(now.getTime() + 3_000));
    await store.audit();
  });

  it('saves, resends, and revokes an invitation link, then refuses a taken request', async () => {
    const linkHash = 'b'.repeat(64);
    const expiresAt = new Date(now.getTime() + 86_400_000);
    expect(await store.saveLink('other@example.com', linkHash, expiresAt)).toBe(true);
    expect(await store.saveLink('missing@example.com', linkHash, expiresAt)).toBe(false);
    expect(await store.resendInvitation('other@example.com', 'c'.repeat(64), expiresAt)).toBe(true);
    expect(await store.resendInvitation(
      'nutri@example.com',
      'd'.repeat(64),
      expiresAt,
    )).toBe(false);
    expect(await store.revokeInvitation('other@example.com')).toBe(true);
    expect(await store.revokeInvitation('missing@example.com')).toBe(false);
    expect(await store.setPassword('missing-link', passwordHash, now)).toBe(false);
    expect(await store.requestForAccount({
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      accountId,
      email: 'nutri@example.com',
      name: 'Clara',
      council: 'CRN',
      region: 'BR',
      registration: '12345',
      now,
    })).toBe('taken');
    expect(await store.list('approved')).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: professionalId, email: 'nutri@example.com' }),
    ]));
    expect(await store.list(null)).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: professionalId }),
    ]));
    expect(await store.resetSecondFactor(professionalId, now)).toBe(true);
    expect(await store.resetSecondFactor(professionalId, now)).toBe(false);
    expect(await store.passwordHash(professionalId)).toBe(passwordHash);
    expect(await store.passwordHash(otherId)).toBeNull();
  });

  it('holds and clears a leftover trusted device', async () => {
    const deviceHash = 'e'.repeat(64);
    expect(await store.trustedDeviceHolds(deviceHash, professionalId, now)).toBe(false);
    await store.saveTrustedDevice(
      deviceHash,
      professionalId,
      now,
      new Date(now.getTime() + 86_400_000),
    );
    expect(await store.trustedDeviceHolds(deviceHash, professionalId, now)).toBe(true);
    await store.clearTrustedDevices(professionalId);
    expect(await store.trustedDeviceHolds(deviceHash, professionalId, now)).toBe(false);
  });
});
