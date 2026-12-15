import { randomUUID } from 'node:crypto';
import { HealthReveals, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresRevealStore from './postgres-reveal-store';
import UuidSource from './uuid-source';

const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
const support: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000aa', roles: ['support'], origin: 'test',
};
const admin: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000bb', roles: ['super admin'], origin: 'test',
};
const editor: OperatorContext = { ...support, roles: ['catalog editor'] };

// 003/FR-012 (T-110, AC-012.1) on a real Postgres engine: the masked list, a reveal with a
// justification, the read while open, the mask again after expiry, the audit that keeps the
// read, and the content never stored outside its sealed column.
describe('health reveal on Postgres (003/FR-012)', () => {
  let database: Sequelize;
  let now: Date;
  let reveals: HealthReveals;
  let accountId: string;
  let memberId: string;
  let doseId: string;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-11T10:00:00Z');
    const groupId = randomUUID();
    accountId = randomUUID();
    memberId = randomUUID();
    doseId = randomUUID();
    const protocolId = randomUUID();
    const insert = async (sql: string, replacements: Record<string, unknown> = {}) => {
      await database.query(sql, { replacements });
    };
    await insert(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
         (:support, 'agent@example.com', 'x', ARRAY['support']),
         (:admin, 'root@example.com', 'x', ARRAY['super admin'])`,
      { support: support.operatorId, admin: admin.operatorId },
    );
    await insert('INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)', { groupId });
    await insert(
      `INSERT INTO accounts (id, group_id, email, time_zone)
       VALUES (:accountId, :groupId, 'ana@example.com', 'UTC')`,
      { accountId, groupId },
    );
    await insert(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:memberId, :groupId, 'Ana', 'owner', :accountId)`,
      { memberId, groupId, accountId },
    );
    await insert(
      `INSERT INTO profiles (member_id, group_id, sealed, updated_at)
       VALUES (:memberId, :groupId, :sealed, :at)`,
      {
        memberId, groupId, at: now, sealed: vault.seal(JSON.stringify({ weightKg: 61, healthNotes: 'asma leve' })),
      },
    );
    await insert(
      `INSERT INTO protocols (id, group_id, kind, member_id)
       VALUES (:protocolId, :groupId, 'peptide', :memberId)`,
      { protocolId, groupId, memberId },
    );
    await insert(
      `INSERT INTO scheduled_doses (id, group_id, protocol_id, state, due_on, note)
       VALUES (:doseId, :groupId, :protocolId, 'pending', '2026-12-10', :note)`,
      {
        doseId, groupId, protocolId, note: vault.seal('enjoo depois da dose'),
      },
    );
    const audit = new PostgresAuditStore(database);
    reveals = new HealthReveals({
      store: new PostgresRevealStore(database),
      vault,
      ids: new UuidSource(),
      clock: { now: () => now },
      saveAudit: (row) => audit.audit(row),
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('lists masked items, reveals one with a justification, and masks it after expiry', async () => {
    const listed = await reveals.list(support, accountId);
    expect(listed).toMatchObject({ status: 'ok', listing: { revealMinutes: 15 } });
    if (listed.status !== 'ok') return;
    expect(listed.listing.items.map((item) => [item.kind, item.memberName, item.reveal]))
      .toEqual([['health_profile', 'Ana', null], ['dose_note', 'Ana', null]]);
    expect(JSON.stringify(listed)).not.toContain('enjoo');

    await expect(reveals.reveal(support, {
      accountId, kind: 'dose_note', itemId: doseId, justification: 'curto',
    })).resolves.toEqual({ status: 'invalid', fields: ['justification'] });

    const opened = await reveals.reveal(support, {
      accountId, kind: 'dose_note', itemId: doseId, justification: 'Cliente pediu ajuda no chamado 42',
    });
    expect(opened).toMatchObject({ status: 'revealed', expiresAt: new Date('2026-12-11T10:15:00Z') });
    if (opened.status !== 'revealed') return;
    await expect(reveals.read(support, opened.id)).resolves.toEqual({
      status: 'ok', fields: [{ field: 'note', value: 'enjoo depois da dose' }],
    });
    // Another operator cannot read this reveal.
    await expect(reveals.read(admin, opened.id)).resolves.toEqual({ status: 'expired' });
    const again = await reveals.list(support, accountId);
    expect(again.status === 'ok' && again.listing.items[1]!.reveal?.id).toBe(opened.id);

    now = new Date('2026-12-11T10:15:00Z');
    await expect(reveals.read(support, opened.id)).resolves.toEqual({ status: 'expired' });

    const [stored] = await database.query('SELECT justification FROM health_reveals');
    expect(stored).toEqual([{ justification: 'Cliente pediu ajuda no chamado 42' }]);
    // XNU-168: the reveal opening keeps the operator's justification in the audit; the simple
    // read of an open reveal has none.
    const [audit] = await database.query(
      `SELECT target, result, justification FROM audit_events
       WHERE action = 'health:reveal' ORDER BY occurred_at, target`,
    );
    expect(audit).toEqual(expect.arrayContaining([
      {
        target: `reveal:${opened.id}:opened`,
        result: 'allowed',
        justification: 'Cliente pediu ajuda no chamado 42',
      },
      { target: `reveal:${opened.id}`, result: 'allowed', justification: null },
    ]));
    const [everything] = await database.query(
      'SELECT string_agg(target, \' \') AS t FROM audit_events',
    );
    expect(JSON.stringify(everything)).not.toContain('enjoo');
  });

  it('reveals the health profile fields and lets a super admin set the duration', async () => {
    await expect(reveals.setRevealMinutes(support, 30)).resolves.toEqual({ status: 'denied' });
    await expect(reveals.setRevealMinutes(admin, 61)).resolves.toEqual({ status: 'invalid', fields: ['minutes'] });
    await expect(reveals.setRevealMinutes(admin, 5)).resolves.toEqual({ status: 'saved', minutes: 5 });
    const opened = await reveals.reveal(admin, {
      accountId, kind: 'health_profile', itemId: memberId, justification: 'Revisão pedida pelo titular',
    });
    expect(opened).toMatchObject({ status: 'revealed', expiresAt: new Date('2026-12-11T10:05:00Z') });
    if (opened.status !== 'revealed') return;
    await expect(reveals.read(admin, opened.id)).resolves.toEqual({
      status: 'ok', fields: [{ field: 'weightKg', value: '61' }, { field: 'healthNotes', value: 'asma leve' }],
    });
  });

  it('refuses other roles, unknown accounts and items, and the operator role cannot read sealed columns', async () => {
    await expect(reveals.list(editor, accountId)).resolves.toEqual({ status: 'denied' });
    await expect(reveals.reveal(editor, {
      accountId, kind: 'dose_note', itemId: doseId, justification: 'qualquer motivo longo',
    })).resolves.toEqual({ status: 'denied' });
    await expect(reveals.read(editor, randomUUID())).resolves.toEqual({ status: 'denied' });
    await expect(reveals.list(support, randomUUID())).resolves.toEqual({ status: 'not_found' });
    await expect(reveals.reveal(support, {
      accountId, kind: 'dose_note', itemId: randomUUID(), justification: 'qualquer motivo longo',
    })).resolves.toEqual({ status: 'not_found' });

    const denied = database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_operator', { transaction });
      await database.query('SELECT note FROM scheduled_doses', { transaction });
    });
    await expect(denied).rejects.toThrow(/permission denied/u);
    const masked = await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_reveal', { transaction });
      const [rows] = await database.query('SELECT note FROM scheduled_doses', { transaction });
      return rows;
    });
    expect(masked).toEqual([]);
  });
  // Review follow-up: the reveal role sees only the protocol and dose note of the reveal's own
  // member, even when a reveal row names a dose of another member.
  it('scopes the reveal policies to the member of the open reveal', async () => {
    const [[group]] = await database.query('SELECT group_id FROM members WHERE id = :memberId', {
      replacements: { memberId },
    }) as [{ group_id: string }[], unknown];
    const other = randomUUID();
    const otherProtocol = randomUUID();
    const otherDose = randomUUID();
    await database.query(
      `INSERT INTO members (id, group_id, name, role) VALUES (:other, :groupId, 'Bia', 'dependent');
       INSERT INTO protocols (id, group_id, kind, member_id)
         VALUES (:otherProtocol, :groupId, 'peptide', :other);
       INSERT INTO scheduled_doses (id, group_id, protocol_id, state, due_on, note)
         VALUES (:otherDose, :groupId, :otherProtocol, 'pending', '2026-12-10', :note)`,
      {
        replacements: {
          other, otherProtocol, otherDose, groupId: group!.group_id, note: vault.seal('outra'),
        },
      },
    );
    const opened = await reveals.reveal(support, {
      accountId, kind: 'dose_note', itemId: doseId, justification: 'Cliente pediu ajuda no chamado 7',
    });
    if (opened.status !== 'revealed') throw new Error('reveal refused');
    // A forged reveal names the other member's dose with this member: the policy refuses it.
    const forged = randomUUID();
    await database.query(
      `INSERT INTO health_reveals (id, operator_id, member_id, item_kind, item_id,
         justification, revealed_at, expires_at)
       SELECT :forged, operator_id, member_id, item_kind, :otherDose, justification,
              revealed_at, expires_at FROM health_reveals WHERE id = :id`,
      { replacements: { forged, otherDose, id: opened.id } },
    );
    const seen = async (revealId: string) => database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_reveal', { transaction });
      await database.query(
        `SELECT set_config('app.reveal_id', :revealId, true),
                set_config('app.operator_id', :operatorId, true),
                set_config('app.at', :at, true)`,
        {
          replacements: { revealId, operatorId: support.operatorId, at: now.toISOString() },
          transaction,
        },
      );
      const [protocols] = await database.query('SELECT member_id FROM protocols', { transaction });
      const [doses] = await database.query('SELECT id FROM scheduled_doses', { transaction });
      return { protocols, doses };
    });
    await expect(seen(opened.id)).resolves.toEqual({
      protocols: [{ member_id: memberId }], doses: [{ id: doseId }],
    });
    await expect(seen(forged)).resolves.toEqual({
      protocols: [{ member_id: memberId }], doses: [],
    });
  });
});
