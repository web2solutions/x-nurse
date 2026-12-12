import { randomUUID } from 'node:crypto';
import { FeedbackDesk, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresFeedbackStore from './postgres-feedback-store';
import UuidSource from './uuid-source';

const support: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000aa', roles: ['support'], origin: 'test',
};
const finance: OperatorContext = { ...support, roles: ['affiliate finance'] };

// 003/FR-015 (AC-015.1) on a real Postgres engine: a customer sends feedback, support marks it
// resolved with a note, and state and note are saved; another account sees nothing of it.
describe('feedback on Postgres (003/FR-015)', () => {
  let database: Sequelize;
  let desk: FeedbackDesk;
  let ana: string;
  let bia: string;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'agent@example.com', 'x', ARRAY['support'])`,
      { replacements: { id: support.operatorId } },
    );
    ana = randomUUID();
    bia = randomUUID();
    await [[ana, 'ana@example.com'], [bia, 'bia@example.com']].reduce(async (previous, [id, email]) => {
      await previous;
      const groupId = randomUUID();
      await database.query('INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)', {
        replacements: { groupId },
      });
      await database.query(
        "INSERT INTO accounts (id, group_id, email, time_zone) VALUES (:id, :groupId, :email, 'UTC')",
        { replacements: { id, groupId, email } },
      );
    }, Promise.resolve());
    const audit = new PostgresAuditStore(database);
    desk = new FeedbackDesk({
      store: new PostgresFeedbackStore(database),
      ids: new UuidSource(),
      clock: { now: () => new Date('2026-12-11T10:00:00Z') },
      saveAudit: (row) => audit.audit(row),
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('a customer sends, support resolves with a note, and both are saved (AC-015.1)', async () => {
    await expect(desk.send(ana, {
      stars: 6, category: 'bug', message: '  ', allowContact: true,
    })).resolves.toEqual({ status: 'invalid', fields: ['message', 'stars'] });
    const sent = await desk.send(ana, {
      stars: 4, category: 'bug', message: 'O lembrete não tocou', allowContact: true,
    });
    expect(sent.status).toBe('ok');
    await desk.send(bia, {
      stars: null, category: 'suggestion', message: 'Modo escuro no app', allowContact: false,
    });
    if (sent.status !== 'ok') return;

    const listed = await desk.list(support, 'new');
    expect(listed).toMatchObject({ status: 'ok' });
    if (listed.status !== 'ok') return;
    expect(listed.entries.map((entry) => [entry.message, entry.contactEmail])).toEqual(
      expect.arrayContaining([['O lembrete não tocou', 'ana@example.com'], ['Modo escuro no app', null]]),
    );

    const noted = await desk.addNote(support, sent.id, 'Reproduzido; correção na próxima versão.');
    expect(noted).toMatchObject({
      status: 'ok', entry: { notes: [{ body: 'Reproduzido; correção na próxima versão.', operatorEmail: 'agent@example.com' }] },
    });
    const resolved = await desk.setState(support, sent.id, 'resolved');
    expect(resolved).toMatchObject({ status: 'ok', entry: { state: 'resolved' } });
    const after = await desk.list(support, 'resolved');
    expect(after.status === 'ok' && after.entries.map((entry) => entry.id)).toEqual([sent.id]);

    // The customer role sees only its own account's rows.
    const own = await database.transaction(async (transaction) => {
      await database.query("SELECT set_config('app.account_id', :bia, true)", { replacements: { bia }, transaction });
      await database.query('SET LOCAL ROLE app_customer', { transaction });
      const [rows] = await database.query('SELECT message FROM feedback', { transaction });
      return rows;
    });
    expect(own).toEqual([{ message: 'Modo escuro no app' }]);

    const [audit] = await database.query(
      "SELECT target FROM audit_events WHERE action = 'feedback:write' ORDER BY target",
    );
    expect(JSON.stringify(audit)).not.toContain('lembrete');
  });

  it('refuses other roles, empty notes, and unknown feedback', async () => {
    await expect(desk.list(finance, null)).resolves.toEqual({ status: 'denied' });
    await expect(desk.setState(finance, randomUUID(), 'read')).resolves.toEqual({ status: 'denied' });
    await expect(desk.addNote(finance, randomUUID(), 'x')).resolves.toEqual({ status: 'denied' });
    await expect(desk.addNote(support, randomUUID(), ' ')).resolves.toEqual({ status: 'invalid', fields: ['body'] });
    await expect(desk.addNote(support, randomUUID(), 'nota')).resolves.toEqual({ status: 'not_found' });
    await expect(desk.setState(support, randomUUID(), 'read')).resolves.toEqual({ status: 'not_found' });
    await expect(desk.list(support, null)).resolves.toEqual({ status: 'ok', entries: [] });
  });
});
