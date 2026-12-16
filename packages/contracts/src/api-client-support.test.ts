import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';
import type { LegalDocumentView } from './legal';

type Call = { url: string; method: string; body: string | null };

function client(answers: [number, unknown][]) {
  const calls: Call[] = [];
  const api = new ApiClient('http://api.test', async (url, init) => {
    calls.push({
      url: url.replace('http://api.test', ''),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? init.body : null,
    });
    const [status, body] = answers.shift()!;
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
  return { api, calls };
}

const id = '00000000-0000-4000-8000-000000000001';
const request = {
  id,
  accountId: id,
  accountEmail: 'ana@example.com',
  memberId: null,
  memberName: null,
  state: 'pending_confirmation' as const,
  reason: 'motivo bem longo',
  requestedVia: 'support' as const,
  requestedByOperatorEmail: 'agent@example.com',
  requestedAt: '2026-12-11T10:00:00.000Z',
  expiresAt: '2026-12-18T10:00:00.000Z',
  confirmedAt: null,
  closedAt: null,
};

describe('api client support calls (003/FR-014, FR-012, FR-013)', () => {
  it('calls the support mail, reveal and deletion routes', async () => {
    const { api, calls } = client([
      [200, { mailSent: true }],
      [200, { mailSent: false }],
      [200, { revealMinutes: 15, items: [] }],
      [201, { id, expiresAt: '2026-12-11T10:15:00.000Z' }],
      [200, { fields: [{ field: 'note', value: 'x' }] }],
      [200, { minutes: 30 }],
      [200, { requests: [request] }],
      [201, { request, mailSent: true }],
      [200, { ...request, state: 'cancelled' }],
      [200, { ...request, state: 'completed' }],
      [204, null],
    ]);
    await expect(api.adminResendConfirmation('t', id)).resolves.toEqual({ mailSent: true });
    await expect(api.adminSendRecovery('t', id)).resolves.toEqual({ mailSent: false });
    await expect(api.adminAccountReveals('t', id)).resolves.toEqual({ revealMinutes: 15, items: [] });
    await expect(api.adminReveal('t', id, { kind: 'dose_note', itemId: id, justification: 'motivo bem longo' }))
      .resolves.toMatchObject({ id });
    await expect(api.adminRevealContent('t', id)).resolves.toEqual({ fields: [{ field: 'note', value: 'x' }] });
    await expect(api.adminSetRevealMinutes('t', 30)).resolves.toBe(30);
    await expect(api.adminDeletions('t')).resolves.toEqual([request]);
    await expect(api.adminRequestDeletion('t', id, 'motivo bem longo')).resolves.toMatchObject({ mailSent: true });
    await expect(api.adminCancelDeletion('t', id)).resolves.toMatchObject({ state: 'cancelled' });
    await expect(api.adminCompleteDeletion('t', id, 'ana@example.com')).resolves.toMatchObject({ state: 'completed' });
    await expect(api.confirmDeletion('a'.repeat(20))).resolves.toBeUndefined();
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `POST /v1/admin/accounts/${id}/resend-confirmation`,
      `POST /v1/admin/accounts/${id}/send-recovery`,
      `GET /v1/admin/accounts/${id}/reveals`,
      `POST /v1/admin/accounts/${id}/reveals`,
      `GET /v1/admin/reveals/${id}`,
      'PUT /v1/admin/settings/reveal-minutes',
      'GET /v1/admin/deletions',
      'POST /v1/admin/deletions',
      `POST /v1/admin/deletions/${id}/cancel`,
      `POST /v1/admin/deletions/${id}/complete`,
      'POST /v1/app/deletion/confirm',
    ]);
    expect(JSON.parse(calls[9]!.body!)).toEqual({ confirmEmail: 'ana@example.com' });
  });
});

describe('api client feedback calls (003/FR-015)', () => {
  it('sends, lists, moves and notes feedback', async () => {
    const entry = {
      id,
      stars: null,
      category: 'other',
      message: 'oi',
      allowContact: false,
      contactEmail: null,
      state: 'new',
      sentAt: '2026-12-11T10:00:00.000Z',
      updatedAt: '2026-12-11T10:00:00.000Z',
      notes: [],
    };
    const { api, calls } = client([
      [201, { id }],
      [200, { entries: [entry] }],
      [200, { entries: [] }],
      [200, { ...entry, state: 'read' }],
      [200, entry],
    ]);
    await expect(api.sendFeedback('t', { message: 'oi' })).resolves.toEqual({ id });
    await expect(api.adminFeedback('t', 'new')).resolves.toHaveLength(1);
    await expect(api.adminFeedback('t', null)).resolves.toEqual([]);
    await expect(api.adminSetFeedbackState('t', id, 'read')).resolves.toMatchObject({ state: 'read' });
    await expect(api.adminAddFeedbackNote('t', id, 'nota')).resolves.toMatchObject({ id });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'POST /v1/app/feedback',
      'GET /v1/admin/feedback?state=new',
      'GET /v1/admin/feedback',
      `POST /v1/admin/feedback/${id}/state`,
      `POST /v1/admin/feedback/${id}/notes`,
    ]);
  });
});

describe('api client content categories (003/FR-027)', () => {
  it('lists, creates, updates and deletes categories', async () => {
    const category = {
      id, kind: 'guide' as const, slug: 'preparo', nameEn: 'Prep', namePt: 'Preparo', color: null, usage: 0,
    };
    const { api, calls } = client([
      [200, { categories: [category] }],
      [201, category],
      [200, category],
      [204, null],
    ]);
    const input = { slug: 'preparo', nameEn: 'Prep', namePt: 'Preparo' };
    await expect(api.adminContentCategories('t', 'guide')).resolves.toEqual([category]);
    await expect(api.adminSaveContentCategory('t', 'guide', null, input)).resolves.toEqual(category);
    await expect(api.adminSaveContentCategory('t', 'guide', id, input)).resolves.toEqual(category);
    await expect(api.adminDeleteContentCategory('t', 'guide', id)).resolves.toBeUndefined();
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /v1/admin/content/categories/guide',
      'POST /v1/admin/content/categories/guide',
      `PUT /v1/admin/content/categories/guide/${id}`,
      `DELETE /v1/admin/content/categories/guide/${id}`,
    ]);
  });
});

describe('api client editorial (003/FR-009, FR-025)', () => {
  it('calls the editorial routes', async () => {
    const entry = {
      id,
      kind: 'term',
      slug: 'meia-vida',
      state: 'draft',
      fields: { termPt: 'Meia-vida', relatedTerms: [] },
      origin: 'import',
      updatedAt: '2026-12-11T10:00:00.000Z',
      publishedAt: null,
      withdrawnAt: null,
      version: 0,
      changed: false,
    };
    const publication = {
      version: 1,
      slug: 'meia-vida',
      fields: {},
      publishedAt: '2026-12-11T10:00:00.000Z',
      publishedByEmail: null,
      visibleFrom: '2026-12-11T10:00:00.000Z',
    };
    const { api, calls } = client([
      [200, { entries: [entry] }],
      [201, entry],
      [200, entry],
      [200, entry],
      [200, entry],
      [200, entry],
      [200, { publications: [publication] }],
      [200, {
        entries: [{
          slug: 'meia-vida', version: 1, visibleFrom: publication.visibleFrom, fields: {},
        }],
      }],
    ]);
    const draft = { slug: 'meia-vida', fields: { termPt: 'Meia-vida' } };
    await expect(api.adminEditorial('t', 'term')).resolves.toHaveLength(1);
    await api.adminSaveEditorial('t', 'term', null, draft);
    await api.adminSaveEditorial('t', 'term', id, draft);
    await api.adminEditorialAction('t', 'term', id, 'publish');
    await api.adminEditorialAction('t', 'term', id, 'withdraw');
    await api.adminEditorialAction('t', 'term', id, { restore: 1 });
    await expect(api.adminEditorialHistory('t', 'term', id)).resolves.toEqual([publication]);
    await expect(api.publicEditorial('term')).resolves.toHaveLength(1);
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /v1/admin/editorial/term',
      'POST /v1/admin/editorial/term',
      `PUT /v1/admin/editorial/term/${id}`,
      `POST /v1/admin/editorial/term/${id}/publish`,
      `POST /v1/admin/editorial/term/${id}/withdraw`,
      `POST /v1/admin/editorial/term/${id}/restore`,
      `GET /v1/admin/editorial/term/${id}/history`,
      'GET /v1/public/editorial/term',
    ]);
    expect(JSON.parse(calls[5]!.body!)).toEqual({ version: 1 });
  });
});

describe('api client comparison pairs (003/FR-028)', () => {
  it('calls the pair routes', async () => {
    const product = { id, slug: 'bpc-157', name: 'BPC-157' };
    const pairs = {
      pairs: [{
        id, categoryId: id, first: product, second: product, createdAt: '2026-12-11T10:00:00.000Z',
      }],
    };
    const { api, calls } = client([[200, pairs], [201, pairs], [200, { pairs: [] }], [200, pairs]]);
    await expect(api.adminPairs('t', id)).resolves.toHaveLength(1);
    await expect(api.adminAddPair('t', id, [id, id])).resolves.toHaveLength(1);
    await expect(api.adminRemovePair('t', id, id)).resolves.toEqual([]);
    await expect(api.publicPairs('peptideos')).resolves.toHaveLength(1);
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET /v1/admin/comparison-pairs/${id}`,
      `POST /v1/admin/comparison-pairs/${id}`,
      `DELETE /v1/admin/comparison-pairs/${id}/${id}`,
      'GET /v1/public/catalog/categories/peptideos/pairs',
    ]);
    expect(JSON.parse(calls[1]!.body!)).toEqual({ products: [id, id] });
  });
});

describe('api client terms and privacy (003/FR-024)', () => {
  it('calls the legal routes', async () => {
    const document: LegalDocumentView = {
      kind: 'terms',
      version: 1,
      bodyPt: 'texto',
      bodyEn: 'text',
      changeNote: null,
      publishedAt: '2026-12-11T10:00:00.000Z',
      publishedByEmail: null,
      acceptances: 0,
    };
    const list = { documents: [document] };
    const { api, calls } = client([
      [200, list], [201, { ...list, siteRefresh: 'confirmed' }], [200, list], [200, list], [200, { documents: [] }],
    ]);
    const input = { bodyPt: 'p'.repeat(25), bodyEn: 'e'.repeat(25), changeNote: null };
    await expect(api.adminLegal('t')).resolves.toHaveLength(1);
    await expect(api.adminPublishLegal('t', 'terms', input))
      .resolves.toEqual({ documents: [document], siteRefresh: 'confirmed' });
    await expect(api.publicLegal()).resolves.toHaveLength(1);
    await expect(api.legalPending('c')).resolves.toHaveLength(1);
    await expect(api.acceptLegal('c', 'terms', 1)).resolves.toEqual([]);
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /v1/admin/legal',
      'POST /v1/admin/legal/terms',
      'GET /v1/public/legal',
      'GET /v1/app/legal/pending',
      'POST /v1/app/legal/accept',
    ]);
    expect(JSON.parse(calls[4]!.body!)).toEqual({ kind: 'terms', version: 1 });
  });
});

describe('api client affiliates (003/FR-016, FR-017)', () => {
  it('calls the affiliate routes', async () => {
    const summary = {
      id,
      code: 'parceira',
      link: 'https://app.test/criar-conta?ref=parceira',
      accountEmail: 'p@example.com',
      createdAt: '2026-12-11T10:00:00.000Z',
      clicks: 1,
      signUps: 1,
      pendingCents: 0,
      balanceCents: 0,
      paidCents: 0,
      openPayouts: 0,
    };
    const detail = { ...summary, commissions: [], payouts: [] };
    const { api, calls } = client([
      [200, { affiliates: [summary], commissionCents: 2000 }],
      [200, { affiliates: [summary], commissionCents: 3000 }],
      [200, detail], [200, detail], [200, detail],
    ]);
    await expect(api.adminAffiliates('t')).resolves.toMatchObject({
      affiliates: [summary], commissionCents: 2000,
    });
    await expect(api.adminSetCommission('t', 3000)).resolves.toMatchObject({ commissionCents: 3000 });
    await expect(api.adminAffiliate('t', id)).resolves.toMatchObject({ code: 'parceira' });
    await api.adminDecideCommission('t', id, id, { action: 'approve' });
    await api.adminDecidePayout('t', id, id, {
      action: 'pay', paidAt: '2026-12-10', externalReference: 'PIX-1',
    });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /v1/admin/affiliates',
      'PUT /v1/admin/affiliate-commission',
      `GET /v1/admin/affiliates/${id}`,
      `POST /v1/admin/affiliates/${id}/commissions/${id}`,
      `POST /v1/admin/affiliates/${id}/payouts/${id}`,
    ]);
  });

  it('calls the affiliate own-side routes (001/FR-037, 002/FR-020)', async () => {
    const own = {
      code: 'parceira',
      link: 'https://app.test/criar-conta?ref=parceira',
      createdAt: '2026-12-11T10:00:00.000Z',
      clicks: 1,
      signUps: 1,
      pendingCents: 2000,
      availableCents: 0,
      paidCents: 0,
      commissions: [],
      payouts: [],
    };
    const { api, calls } = client([
      [200, { affiliate: own }], [200, { affiliate: own }], [200, { affiliate: null }],
      [200, { affiliate: own }], [204, null],
    ]);
    await expect(api.myAffiliate('t')).resolves.toMatchObject({ code: 'parceira' });
    await expect(api.activateAffiliate('t', 'parceira')).resolves.toMatchObject({ clicks: 1 });
    await expect(api.myAffiliate('t')).resolves.toBeNull();
    await expect(api.requestPayout('t', 1500)).resolves.toMatchObject({ pendingCents: 2000 });
    await api.recordAffiliateClick('parceira');
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /v1/app/affiliate',
      'POST /v1/app/affiliate',
      'GET /v1/app/affiliate',
      'POST /v1/app/affiliate/payouts',
      'POST /v1/public/affiliates/parceira/clicks',
    ]);
  });
});

describe('api client operations (003/FR-019, FR-020)', () => {
  it('calls the job and exchange rate routes', async () => {
    const run = {
      id,
      job: 'training-drafts',
      status: 'succeeded',
      startedAt: '2026-12-11T10:00:00.000Z',
      finishedAt: '2026-12-11T10:00:01.000Z',
      affected: 2,
      failures: 0,
      error: null,
      triggeredByEmail: 'root@example.com',
    };
    const jobs = [{ job: 'training-drafts', last: run, recent: [run] }];
    const rates = {
      current: {
        effectiveHour: '2026-12-11T10:00:00.000Z',
        source: 'manual',
        rate: 5.2,
        reason: 'Fonte fora do ar',
        recordedAt: '2026-12-11T10:05:00.000Z',
      },
      history: [],
    };
    const { api, calls } = client([
      [200, { jobs }], [200, { jobs, run }], [200, rates], [200, rates],
    ]);
    await expect(api.adminJobs('t')).resolves.toHaveLength(1);
    await expect(api.adminRerunJob('t', 'training-drafts')).resolves.toMatchObject({ run: { affected: 2 } });
    await expect(api.adminRates('t')).resolves.toMatchObject({ current: { rate: 5.2 } });
    await api.adminSetManualRate('t', { rate: 5.2, reason: 'Fonte fora do ar' });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /v1/admin/jobs',
      'POST /v1/admin/jobs/training-drafts/rerun',
      'GET /v1/admin/exchange-rates',
      'POST /v1/admin/exchange-rates',
    ]);
  });
});
