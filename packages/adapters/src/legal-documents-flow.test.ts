import { randomUUID } from 'node:crypto';
import { LegalDocuments, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresAuthStore from './postgres-auth-store';
import PostgresLegalDocumentStore from './postgres-legal-document-store';

const admin: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000ad', roles: ['super admin'], origin: 'test',
};
const text = (label: string) => ({
  bodyPt: `${label}: texto completo dos termos em português.`,
  bodyEn: `${label}: full text of the terms in English.`,
  changeNote: ` ${label} `,
});

// 003/FR-024 (T-118) on a real Postgres engine: versions numbered per kind, the acceptance at
// sign-up, the block after a new version, the history of acceptances, and the role gate.
describe('terms and privacy on Postgres (003/FR-024)', () => {
  let database: Sequelize;
  let legal: LegalDocuments;
  let now: Date;

  const signUp = async (email: string): Promise<string> => {
    const id = randomUUID();
    await new PostgresAuthStore(database).createAccount({
      id, groupId: randomUUID(), memberId: randomUUID(), email, timeZone: 'UTC', passwordHash: 'h',
    }, { hash: randomUUID(), kind: 'confirmation', expiresAt: now });
    return id;
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'root@example.com', 'x', ARRAY['super admin'])`,
      { replacements: { id: admin.operatorId } },
    );
    now = new Date('2026-12-11T10:00:00Z');
    const audit = new PostgresAuditStore(database);
    legal = new LegalDocuments({
      store: new PostgresLegalDocumentStore(database),
      clock: { now: () => now },
      saveAudit: (row) => audit.audit(row),
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('accepts at sign-up, blocks after a new version, and keeps the history', async () => {
    const early = await signUp('early@example.com');
    await expect(legal.pending(early)).resolves.toEqual([]);

    const first = await legal.publish(admin, 'terms', text('v1'));
    expect(first.status === 'ok' && first.documents[0]).toMatchObject({
      kind: 'terms', version: 1, changeNote: 'v1', publishedByEmail: 'root@example.com', acceptances: 0,
    });
    await legal.publish(admin, 'privacy', text('p1'));
    expect((await legal.pending(early)).map((entry) => [entry.kind, entry.version]))
      .toEqual([['terms', 1], ['privacy', 1]]);

    const late = await signUp('late@example.com');
    await expect(legal.pending(late)).resolves.toEqual([]);

    now = new Date('2026-12-12T10:00:00Z');
    await legal.publish(admin, 'terms', { ...text('v2'), changeNote: null });
    expect((await legal.pending(late)).map((entry) => [entry.kind, entry.version]))
      .toEqual([['terms', 2]]);
    await expect(legal.accept(late, 'terms', 1)).resolves.toEqual({
      status: 'conflict', code: 'version_outdated',
    });
    await expect(legal.accept(late, 'terms', 2)).resolves.toEqual({ status: 'ok', pending: [] });
    await expect(legal.accept(late, 'terms', 2)).resolves.toEqual({ status: 'ok', pending: [] });

    expect((await legal.current()).map((entry) => [entry.kind, entry.version]))
      .toEqual([['privacy', 1], ['terms', 2]]);
    const history = await legal.history(admin);
    expect(history.status === 'ok' && history.documents.map((entry) => [
      entry.kind, entry.version, entry.acceptances, entry.changeNote,
    ])).toEqual([['terms', 2, 1, null], ['privacy', 1, 1, 'p1'], ['terms', 1, 1, 'v1']]);
    const [rows] = await database.query(
      'SELECT kind, version FROM legal_acceptances WHERE account_id = :late ORDER BY kind, version',
      { replacements: { late } },
    );
    expect(rows).toEqual([
      { kind: 'privacy', version: 1 }, { kind: 'terms', version: 1 }, { kind: 'terms', version: 2 },
    ]);
  });

  it('lets only the super admin read and publish, and keeps acceptances per account', async () => {
    const support = { ...admin, roles: ['support'] };
    await expect(legal.history(support)).resolves.toEqual({ status: 'denied' });
    await expect(legal.publish(support, 'terms', text('x'))).resolves.toEqual({ status: 'denied' });
    await legal.publish(admin, 'terms', text('v1'));
    const one = await signUp('one@example.com');
    const two = await signUp('two@example.com');
    await legal.publish(admin, 'terms', text('v2'));
    await legal.accept(one, 'terms', 2);
    // Row security: the account reads only its own acceptance.
    await expect(legal.pending(two)).resolves.toHaveLength(1);
    await expect(legal.pending(one)).resolves.toEqual([]);
  });
});
