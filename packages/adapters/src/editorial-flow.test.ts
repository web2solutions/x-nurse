import { EditorialDesk, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresEditorialStore from './postgres-editorial-store';
import UuidSource from './uuid-source';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000ed', roles: ['catalog editor'], origin: 'test',
};
const support: OperatorContext = { ...editor, roles: ['support'] };

// 003/FR-009, FR-010, FR-025, FR-026 on a real Postgres engine: publishing refuses missing
// texts by name, every publish is a version, restoring copies a version into the working copy
// without touching the public or the history, and scheduled news shows only when its time comes.
describe('editorial content on Postgres', () => {
  let database: Sequelize;
  let now: Date;
  let desk: EditorialDesk;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'editor@example.com', 'x', ARRAY['catalog editor'])`,
      { replacements: { id: editor.operatorId } },
    );
    now = new Date('2026-12-11T10:00:00Z');
    const audit = new PostgresAuditStore(database);
    desk = new EditorialDesk({
      store: new PostgresEditorialStore(database),
      ids: new UuidSource(),
      clock: { now: () => now },
      saveAudit: (row) => audit.audit(row),
      reservedArticleSlugs: ['peptideos'],
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('refuses a glossary draft without definitions, then versions and restores it (AC-025.1, AC-009.1)', async () => {
    const made = await desk.create(editor, 'term', {
      slug: 'meia-vida', fields: { termPt: 'Meia-vida', termEn: 'Half-life', bogus: 'x' },
    });
    expect(made).toMatchObject({ status: 'ok', entry: { state: 'draft', version: 0, origin: 'operator' } });
    if (made.status !== 'ok') return;
    expect(made.entry.fields).toEqual({
      categoryId: null, termPt: 'Meia-vida', termEn: 'Half-life', definitionPt: null, definitionEn: null,
    });
    const { id } = made.entry;
    await expect(desk.publish(editor, 'term', id))
      .resolves.toEqual({ status: 'incomplete', missing: ['definitionPt', 'definitionEn'] });

    const texts = (pt: string) => ({
      termPt: 'Meia-vida', termEn: 'Half-life', definitionPt: pt, definitionEn: 'Time to halve.',
    });
    await desk.save(editor, 'term', id, { slug: 'meia-vida', fields: texts('Primeira versão.') });
    await expect(desk.publish(editor, 'term', id)).resolves.toMatchObject({ status: 'ok', entry: { version: 1 } });
    now = new Date('2026-12-11T11:00:00Z');
    await desk.save(editor, 'term', id, { slug: 'meia-vida', fields: texts('Segunda versão.') });
    await desk.publish(editor, 'term', id);
    now = new Date('2026-12-11T12:00:00Z');
    await desk.save(editor, 'term', id, { slug: 'meia-vida', fields: texts('Terceira versão.') });
    await desk.publish(editor, 'term', id);

    now = new Date('2026-12-11T13:00:00Z');
    const restored = await desk.restore(editor, 'term', id, 1);
    expect(restored).toMatchObject({
      status: 'ok',
      entry: {
        state: 'published', version: 3, changed: true, fields: { definitionPt: 'Primeira versão.' },
      },
    });
    const history = await desk.history(support, 'term', id);
    expect(history.status === 'ok' && history.publications.map((entry) => [entry.version, entry.fields.definitionPt]))
      .toEqual([[3, 'Terceira versão.'], [2, 'Segunda versão.'], [1, 'Primeira versão.']]);
    expect(history.status === 'ok' && history.publications[0]?.publishedByEmail).toBe('editor@example.com');
    const visible = await desk.visible('term');
    expect(visible.map((entry) => [entry.version, entry.fields.definitionPt])).toEqual([[3, 'Terceira versão.']]);

    // An address reassigned to another draft cannot be reclaimed by restoring a version.
    const current = { slug: 'novo-endereco', fields: texts('Endereço novo.') };
    expect((await desk.save(editor, 'term', id, current)).status).toBe('ok');
    const reassigned = { slug: 'meia-vida', fields: texts('Outro termo.') };
    expect((await desk.create(editor, 'term', reassigned)).status).toBe('ok');
    const conflict = { status: 'conflict', code: 'slug_taken' } as const;
    expect(await desk.save(editor, 'term', id, reassigned)).toEqual(conflict);
    expect(await desk.restore(editor, 'term', id, 1)).toEqual(conflict);
    expect(await desk.list({ ...support, roles: ['affiliate finance'] }, 'term'))
      .toEqual({ status: 'denied' });
    expect(await desk.list(editor, 'term')).toMatchObject({
      entries: expect.arrayContaining([expect.objectContaining({ id, slug: current.slug })]),
    });
    const store = new PostgresEditorialStore(database);
    const ids = new UuidSource();
    expect(await store.publish('term', ids.next(), {
      id: ids.next(), by: editor.operatorId, at: now, visibleFrom: now, state: 'published',
    })).toBe('not_found');
    await desk.withdraw(editor, 'term', id);
    await expect(desk.visible('term')).resolves.toEqual([]);
  });

  it('names the missing Portuguese body of an article (AC-026.1)', async () => {
    const [category] = await database.query(
      `INSERT INTO guide_categories (id, slug, name_en, name_pt)
       VALUES ('00000000-0000-4000-8000-0000000000c1', 'preparo', 'Prep', 'Preparo') RETURNING id`,
    );
    const categoryId = (category as { id: string }[])[0]!.id;
    const made = await desk.create(editor, 'article', {
      slug: 'como-reconstituir',
      fields: {
        categoryId,
        titlePt: 'Como reconstituir',
        titleEn: 'How to reconstitute',
        summaryPt: 'Resumo',
        summaryEn: 'Summary',
        bodyEn: 'Body',
        articleDate: '2026-12-01',
        relatedProducts: [],
        relatedTerms: ['00000000-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-0000000000aa'],
      },
    });
    expect(made).toMatchObject({
      status: 'ok', entry: { fields: { articleDate: '2026-12-01', relatedTerms: ['00000000-0000-4000-8000-0000000000aa'] } },
    });
    if (made.status !== 'ok') return;
    await expect(desk.publish(editor, 'article', made.entry.id))
      .resolves.toEqual({ status: 'incomplete', missing: ['bodyPt'] });
    await expect(desk.create(editor, 'article', { slug: 'como-reconstituir', fields: {} }))
      .resolves.toEqual({ status: 'conflict', code: 'slug_taken' });
  });

  it('shows scheduled news only when its time arrives (AC-010.1)', async () => {
    // The schedule must stay in the future of the database clock at any run date: anchor it
    // a day ahead instead of naming a calendar day (a fixed day turns the test false once
    // that day passes).
    const scheduledAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      .replace(/\.\d{3}Z$/u, 'Z');
    const made = await desk.create(editor, 'news', {
      slug: 'nova-regra',
      fields: {
        titlePt: 'Nova regra',
        titleEn: 'New rule',
        summaryPt: 'Resumo',
        summaryEn: 'Summary',
        source: 'Agência',
        destination: 'https://example.com/regra',
        newsDate: scheduledAt.slice(0, 10),
        scheduledAt,
      },
    });
    if (made.status !== 'ok') throw new Error('not created');
    await expect(desk.publish(editor, 'news', made.entry.id)).resolves.toMatchObject({ status: 'ok' });
    // The policy compares with the database clock: a schedule in the past shows, one in the
    // future does not.
    await expect(desk.visible('news')).resolves.toEqual([]);
    await database.query("UPDATE publications SET visible_from = now() - interval '1 minute'");
    await expect(desk.visible('news')).resolves.toMatchObject([{ slug: 'nova-regra', fields: { scheduledAt } }]);
  });

  it('stores the news lifecycle and the withdrawal moment (0019 item 16, XNU-173)', async () => {
    const scheduledAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      .replace(/\.\d{3}Z$/u, 'Z');
    const newsFields = {
      titlePt: 'Regra retirada',
      titleEn: 'Withdrawn rule',
      summaryPt: 'Resumo',
      summaryEn: 'Summary',
      source: 'Agência',
      destination: 'https://example.com/regra',
      newsDate: scheduledAt.slice(0, 10),
      scheduledAt,
    };
    const made = await desk.create(editor, 'news', { slug: 'regra-retirada', fields: newsFields });
    if (made.status !== 'ok') throw new Error('not created');
    const { id } = made.entry;

    // A future schedule stores `scheduled` (decision 0019 item 16), not `published`.
    await expect(desk.publish(editor, 'news', id))
      .resolves.toMatchObject({ status: 'ok', entry: { state: 'scheduled', version: 1 } });
    const stored = await database.query(
      'SELECT state, withdrawn_at FROM news_items WHERE id = :id',
      { replacements: { id } },
    );
    expect((stored[0] as { state: string; withdrawn_at: unknown }[])[0]).toEqual(
      { state: 'scheduled', withdrawn_at: null },
    );

    // When the schedule's time arrives, an operator read flips the stored state to
    // `published` — no job — and the public sees the item.
    await database.query("UPDATE publications SET visible_from = now() - interval '1 minute'");
    const listed = await desk.list(editor, 'news');
    expect(listed.status === 'ok' && listed.entries.map((entry) => entry.state)).toEqual(['published']);
    await expect(desk.visible('news')).resolves.toMatchObject([{ slug: 'regra-retirada' }]);

    // Withdrawing stores `withdrawn` with the moment; the item leaves the public feed.
    now = new Date('2026-12-11T14:00:00Z');
    const withdrawn = await desk.withdraw(editor, 'news', id);
    expect(withdrawn).toMatchObject({ status: 'ok', entry: { state: 'withdrawn' } });
    expect(withdrawn.status === 'ok' && withdrawn.entry.withdrawnAt?.toISOString())
      .toBe('2026-12-11T14:00:00.000Z');
    const afterWithdraw = await database.query(
      'SELECT state, withdrawn_at FROM news_items WHERE id = :id',
      { replacements: { id } },
    );
    expect((afterWithdraw[0] as { state: string; withdrawn_at: Date }[])[0]).toMatchObject({
      state: 'withdrawn',
    });
    expect(((afterWithdraw[0] as { withdrawn_at: Date }[])[0]!.withdrawn_at).toISOString())
      .toBe('2026-12-11T14:00:00.000Z');
    await expect(desk.visible('news')).resolves.toEqual([]);

    // Republishing clears the withdrawal moment and publishes at once without a schedule.
    await desk.save(editor, 'news', id, {
      slug: 'regra-retirada',
      fields: { ...newsFields, scheduledAt: null },
    });
    const republished = await desk.publish(editor, 'news', id);
    expect(republished).toMatchObject({
      status: 'ok',
      entry: { state: 'published', version: 2, withdrawnAt: null },
    });

    // Glossary terms keep their archived stand-in and never carry a withdrawal moment.
    const term = await desk.create(editor, 'term', {
      slug: 'termo-arquivado',
      fields: {
        termPt: 'Termo', termEn: 'Term', definitionPt: 'Definição.', definitionEn: 'Definition.',
      },
    });
    if (term.status !== 'ok') throw new Error('not created');
    await desk.publish(editor, 'term', term.entry.id);
    const archived = await desk.withdraw(editor, 'term', term.entry.id);
    expect(archived).toMatchObject({
      status: 'ok',
      entry: { state: 'archived', withdrawnAt: null },
    });
  });

  it('keeps a scheduled revision pending while its previous version is public (AC-010.1, XNU-300)', async () => {
    const scheduledAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      .replace(/\.\d{3}Z$/u, 'Z');
    const fields = {
      titlePt: 'Primeira versão',
      titleEn: 'First version',
      summaryPt: 'Resumo',
      summaryEn: 'Summary',
      source: 'Agência',
      destination: 'https://example.com/revisao',
      newsDate: scheduledAt.slice(0, 10),
      scheduledAt: null,
    };
    const made = await desk.create(editor, 'news', { slug: 'revisao', fields });
    if (made.status !== 'ok') throw new Error('not created');
    const { id } = made.entry;
    await desk.publish(editor, 'news', id);
    await desk.save(editor, 'news', id, {
      slug: 'revisao', fields: { ...fields, titlePt: 'Segunda versão', scheduledAt },
    });

    // Version 1 is already visible, which says nothing about the time of version 2.
    await expect(desk.publish(editor, 'news', id))
      .resolves.toMatchObject({ status: 'ok', entry: { state: 'scheduled', version: 2 } });
    await expect(desk.list(editor, 'news'))
      .resolves.toMatchObject({ entries: [{ id, state: 'scheduled', version: 2 }] });
    await expect(desk.visible('news'))
      .resolves.toMatchObject([{ version: 1, fields: { titlePt: 'Primeira versão' } }]);

    // At the exact moment of version 2 the public reads it and the state flips.
    await database.query('UPDATE publications SET visible_from = now() WHERE version = 2');
    await expect(desk.visible('news'))
      .resolves.toMatchObject([{ version: 2, fields: { titlePt: 'Segunda versão' } }]);
    await expect(desk.list(editor, 'news'))
      .resolves.toMatchObject({ entries: [{ id, state: 'published', version: 2 }] });
  });

  it('keeps a withdrawn version private when a later one is scheduled (AC-010.2, XNU-323)', async () => {
    const scheduledAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      .replace(/\.\d{3}Z$/u, 'Z');
    const fields = {
      titlePt: 'Versão retirada',
      titleEn: 'Withdrawn version',
      summaryPt: 'Resumo',
      summaryEn: 'Summary',
      source: 'Agência',
      destination: 'https://example.com/retirada',
      newsDate: scheduledAt.slice(0, 10),
      scheduledAt: null,
    };
    const made = await desk.create(editor, 'news', { slug: 'retirada', fields });
    if (made.status !== 'ok') throw new Error('not created');
    const { id } = made.entry;
    await desk.publish(editor, 'news', id);
    await desk.withdraw(editor, 'news', id);
    await desk.save(editor, 'news', id, {
      slug: 'retirada', fields: { ...fields, titlePt: 'Versão nova', scheduledAt },
    });

    await expect(desk.publish(editor, 'news', id))
      .resolves.toMatchObject({ status: 'ok', entry: { state: 'scheduled', version: 2 } });
    await expect(desk.visible('news')).resolves.toEqual([]);

    await database.query('UPDATE publications SET visible_from = now() WHERE version = 2');
    await expect(desk.visible('news'))
      .resolves.toMatchObject([{ version: 2, fields: { titlePt: 'Versão nova' } }]);

    // The history keeps every version, the withdrawn one included.
    const history = await desk.history(support, 'news', id);
    expect(history.status === 'ok' && history.publications.map((entry) => entry.version))
      .toEqual([2, 1]);

    // A second withdrawal covers both versions, and an immediate publication is public at once.
    await desk.withdraw(editor, 'news', id);
    await desk.save(editor, 'news', id, { slug: 'retirada', fields });
    await desk.publish(editor, 'news', id);
    await expect(desk.visible('news')).resolves.toMatchObject([{ version: 3 }]);
  });

  it('lets support read and refuses its writes', async () => {
    await expect(desk.list(support, 'news')).resolves.toEqual({ status: 'ok', entries: [] });
    const unknown = '00000000-0000-4000-8000-0000000000ff';
    await expect(desk.create(support, 'news', { slug: 'x', fields: {} })).resolves.toEqual({ status: 'denied' });
    await expect(desk.save(support, 'news', unknown, { slug: 'x', fields: {} })).resolves.toEqual({ status: 'denied' });
    await expect(desk.publish(support, 'news', unknown)).resolves.toEqual({ status: 'denied' });
    await expect(desk.withdraw(support, 'news', unknown)).resolves.toEqual({ status: 'denied' });
    await expect(desk.restore(support, 'news', unknown, 1)).resolves.toEqual({ status: 'denied' });
    await expect(desk.history({ ...support, roles: ['affiliate finance'] }, 'news', unknown))
      .resolves.toEqual({ status: 'denied' });
    await expect(desk.publish(editor, 'news', unknown)).resolves.toEqual({ status: 'not_found' });
    await expect(desk.withdraw(editor, 'news', unknown)).resolves.toEqual({ status: 'not_found' });
    await expect(desk.history(editor, 'news', unknown)).resolves.toEqual({ status: 'not_found' });
    await expect(desk.restore(editor, 'news', unknown, 1)).resolves.toEqual({ status: 'not_found' });
    await expect(desk.save(editor, 'news', unknown, { slug: 'x', fields: {} })).resolves.toEqual({ status: 'not_found' });
  });

  it('refuses a guide article on an address the site keeps (005/AC-028.5)', async () => {
    const taken = { status: 'conflict', code: 'slug_taken' } as const;
    const draft = { slug: 'peptideos', fields: { titlePt: 'Peptídeos' } };
    await expect(desk.create(editor, 'article', draft)).resolves.toEqual(taken);
    const made = await desk.create(editor, 'article', { ...draft, slug: 'leitura' });
    if (made.status !== 'ok') throw new Error(made.status);
    await expect(desk.save(editor, 'article', made.entry.id, draft)).resolves.toEqual(taken);
    // A draft saved before the address was reserved cannot be published on it.
    await database.query("UPDATE guide_articles SET slug = 'peptideos' WHERE id = :id", {
      replacements: { id: made.entry.id },
    });
    await expect(desk.publish(editor, 'article', made.entry.id)).resolves.toEqual(taken);
    // Only articles live under /guia.
    await expect(desk.create(editor, 'term', { slug: 'peptideos', fields: {} }))
      .resolves.toMatchObject({ status: 'ok' });
  });
});
