import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import type { OperatorRecord } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresProfessionalStore from './postgres-professional-store';

const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const email = 'nutri-store@example.com';
const passwordHash = 'argon-hash';
const registration = {
  name: 'Clara', council: 'CRN', region: 'BR', registration: '12345',
};
const ticketHash = 'a'.repeat(64);
const tokenHash = 'b'.repeat(64);
const later = new Date('2026-12-28T13:00:00Z');
const now = new Date('2026-12-28T12:00:00Z');

describe('professional store sessions and links (021/FR-020, FR-021)', () => {
  let database: Sequelize;
  let store: PostgresProfessionalStore;

  const account = async (): Promise<OperatorRecord> => {
    const found = await store.findById(id);
    if (found === null) throw new Error('professional account missing');
    return found;
  };

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    store = new PostgresProfessionalStore(database);
    await database.query(
      `INSERT INTO professional_accounts
         (id, email, name, council, region, registration, status, created_at, password_hash)
       VALUES (:id, :email, :name, :council, :region, :registration, 'approved', :now, :passwordHash)`,
      {
        replacements: {
          id, email, ...registration, now, passwordHash,
        },
      },
    );
  }, 60_000);

  afterAll(async () => {
    await database.close();
  });

  it('033/AC-009.1 enrolls the second factor, opens a session, and ends it', async () => {
    expect(await store.findByPendingTicket(ticketHash)).toBeNull();
    await store.savePending(id, 'sealed-secret', ticketHash, later);
    const pending = await store.findByPendingTicket(ticketHash);
    expect(pending).toMatchObject({ id, email, pendingSecretSealed: 'sealed-secret' });
    expect(await store.enroll({
      operatorId: id,
      ticketHash: 'wrong',
      secretSealed: 'sealed-secret',
      step: 1,
      now,
    })).toBe(false);
    expect(await store.enroll({
      operatorId: id,
      ticketHash,
      secretSealed: 'sealed-secret',
      step: 1,
      now,
    })).toBe(true);
    expect(await store.enroll({
      operatorId: id,
      ticketHash,
      secretSealed: 'sealed-secret',
      step: 2,
      now,
    })).toBe(false);
    expect(await store.useStep(id, 2, 'other-secret')).toBe(false);
    expect(await store.useStep(id, 2, 'sealed-secret')).toBe(true);
    expect(await store.useStep(id, 2, 'sealed-secret')).toBe(false);
    const operator = await account();
    expect(operator.totpSecretSealed).toBe('sealed-secret');
    expect(await store.createSession(tokenHash, {
      ...operator,
      passwordHash: 'wrong',
    }, now)).toBe(false);
    expect(await store.createSession(tokenHash, operator, now)).toBe(true);
    expect(await store.findSession('missing')).toBeNull();
    const session = await store.findSession(tokenHash);
    expect(session).toMatchObject({ operatorId: id, ended: false });
    await store.touchSession(tokenHash, later);
    const touched = await store.findSession(tokenHash);
    expect(touched?.lastUsedAt.getTime()).toBe(later.getTime());
    await store.endSession(tokenHash, later);
    expect(await store.findSession(tokenHash)).toMatchObject({ ended: true });
    expect(await store.createSession('c'.repeat(64), operator, later)).toBe(true);
    await store.endAllSessions(id, later);
    await store.audit({
      operatorId: id,
      roles: ['professional'],
      action: 'operator_sign_out',
      result: 'allowed',
      origin: 'test',
      at: later,
    });
  });

  it('033/AC-009.1 saves a password link only for an existing account', async () => {
    const linkHash = 'd'.repeat(64);
    expect(await store.saveLink('nobody@example.com', linkHash, later)).toBe(false);
    expect(await store.saveLink(email, linkHash, later)).toBe(true);
  });
});
