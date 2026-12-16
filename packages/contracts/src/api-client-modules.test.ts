import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';

const protocol = {
  id: 'p1',
  productId: 'prod1',
  itemId: 'i1',
  name: 'BPC-157',
  doseMg: 0.5,
  frequency: 'daily',
  weekday: null,
  weekdays: [],
  intervalDays: null,
  times: ['08:00'],
  state: 'active',
  startedOn: '2026-12-07',
  endedOn: null,
  memberId: null,
  memberEmail: null,
  kind: 'explicit',
  description: 'Ciclo.',
  notes: null,
  plannedEnd: '2027-02-01',
};

const adjustment = {
  id: 'a1',
  previousDoseMg: 0.25,
  newDoseMg: 0.5,
  previousFrequency: null,
  newFrequency: null,
  reason: 'titration_up',
  note: 'Tolerância boa.',
  effectiveOn: '2026-12-01',
  createdAt: '2026-12-01T12:00:00.000Z',
};

const record = {
  day: '2026-12-06',
  weightKg: 71,
  note: null,
  photos: [{
    id: 'f1', angle: 'front', note: null, url: '/v1/app/files/f1?grant=x', createdAt: '2026-12-06T12:00:00.000Z',
  }],
};

const exam = {
  id: 'e1',
  memberId: 'm1',
  memberName: 'Dono',
  collectedOn: '2026-12-10',
  source: 'typed',
  origin: 'typed',
  file: null,
  values: [{ analyte: 'Testosterona total', value: '612', unit: 'ng/dL' }],
  createdAt: '2026-12-10T12:00:00.000Z',
};

const proposal = {
  id: 'pr1',
  memberId: 'm1',
  memberName: 'Dono',
  source: 'pdf',
  collectedOn: '2026-12-10',
  file: { id: 'f1', contentType: 'application/pdf', url: '/v1/app/files/f1?grant=x' },
  values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
  createdAt: '2026-12-10T12:00:00.000Z',
  expiresAt: '2026-12-15T12:00:00.000Z',
};

const order = {
  id: 'o1',
  orderedOn: '2026-12-01',
  state: 'open',
  notes: '',
  amountUsd: 38,
  items: [{
    id: 'i1', productName: 'BPC-157', quantity: 2, contentMg: 10, costUsd: 38, inventoryItemId: null,
  }],
  createdAt: '2026-12-01T12:00:00.000Z',
};

const spending = {
  month: { usd: 38, brl: 190 },
  year: { usd: 38, brl: 190 },
  months: [{ month: '2026-12', usd: 38, brl: 190 }],
  rate: { rate: 5, hour: '2026-12-13T12:00:00.000Z', source: 'manual' },
};

const link = {
  id: 'l1',
  protocolId: 'p1',
  protocolName: 'BPC-157',
  token: 'tok',
  active: true,
  createdAt: '2026-12-13T12:00:00.000Z',
};

const calendar = { token: 'cal', active: true, createdAt: '2026-12-13T12:00:00.000Z' };

const publicProtocol = {
  name: 'BPC-157',
  substance: {
    product: 'BPC-157', doseMg: 0.5, frequency: 'daily', times: ['08:00'], weekdays: [], intervalDays: null,
  },
  startedOn: '2026-12-07',
  plannedEnd: null,
  member: 'Dono',
};

const publicFeed = {
  days: [{
    day: '2026-12-13',
    doses: [{
      time: '08:00', substance: 'BPC-157', doseMg: 0.5, member: 'Dono',
    }],
  }],
};

// 012: the module calls of the ApiClient — path, method, bearer, and payload parsing.
describe('api client module calls (012/FR-001..FR-042)', () => {
  it('hits every module route with the customer token', async () => {
    const calls: { url: string; method: string; auth: string | null }[] = [];
    const answers: unknown[] = [
      protocol, {
        scheduled: 1, taken: 1, skipped: 0, percentage: 100, daysLeft: 10,
      },
      { adjustments: [adjustment] }, { memberId: 'm1', records: [record] },
      { memberId: 'm1', records: [record] }, record, null, record, null,
      { memberId: 'm1', results: [exam] }, exam, exam, null,
      { memberId: 'm1', proposals: [proposal] }, { memberId: 'm1', proposals: [proposal] },
      proposal, exam, null,
      { orders: [order] }, order, order, order, order, spending, { rate: spending.rate },
      { links: [link], calendar }, { link }, null, { calendar }, null,
      publicProtocol, publicFeed, 'not-found', 'not-found',
    ];
    const api = new ApiClient('http://api.test', async (url, init) => {
      calls.push({
        url: url.replace('http://api.test', ''),
        method: init?.method ?? 'GET',
        auth: new Headers(init?.headers).get('authorization'),
      });
      const answer = answers.shift();
      if (answer === 'not-found') {
        return new Response(JSON.stringify({ code: 'not_found', fields: [] }), { status: 404 });
      }
      return new Response(JSON.stringify(answer), { status: 200 });
    });

    await expect(api.saveProtocolDetail('t', 'p1', {
      description: 'Ciclo.', notes: null, plannedEnd: '2027-02-01',
    })).resolves.toMatchObject({ id: 'p1' });
    await expect(api.protocolAdherence('t', 'p1')).resolves.toMatchObject({ percentage: 100 });
    await expect(api.protocolAdjustments('t', 'p1')).resolves.toHaveLength(1);
    await expect(api.progress('t')).resolves.toMatchObject({ memberId: 'm1' });
    await api.progress('t', 'm1');
    await expect(api.saveWeight('t', '2026-12-06', { memberId: 'm1', weightKg: 71 }))
      .resolves.toMatchObject({ day: '2026-12-06' });
    await api.deleteWeight('t', '2026-12-06', 'm1');
    await api.addProgressPhoto('t', '2026-12-06', {
      memberId: 'm1', angle: 'front', file: { contentType: 'image/png', dataBase64: 'AA==' },
    });
    await api.deleteProgressPhoto('t', 'f1');
    await expect(api.exams('t')).resolves.toMatchObject({ memberId: 'm1' });
    await expect(api.addExam('t', {
      memberId: 'm1',
      collectedOn: '2026-12-10',
      source: 'typed',
      values: [{ analyte: 'Testosterona total', value: '612', unit: 'ng/dL' }],
    })).resolves.toMatchObject({ id: 'e1' });
    await api.editExam('t', 'e1', { values: [{ analyte: 'A', value: '1', unit: 'mg/dL' }] });
    await api.deleteExam('t', 'e1');
    // Sealed lab result proposals (001/FR-040, decision 0019 item 19).
    await expect(api.examProposals('t')).resolves.toMatchObject({ memberId: 'm1' });
    await api.examProposals('t', 'm1');
    expect(calls.at(-1)?.url).toBe('/v1/app/exam-proposals?memberId=m1');
    await expect(api.proposeExam('t', {
      memberId: 'm1',
      source: 'pdf',
      file: { contentType: 'application/pdf', dataBase64: 'AA==' },
    })).resolves.toMatchObject({ id: 'pr1' });
    await expect(api.confirmExamProposal('t', 'pr1', {
      collectedOn: '2026-12-10',
      values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
    })).resolves.toMatchObject({ id: 'e1' });
    await api.discardExamProposal('t', 'pr1');
    await expect(api.orders('t')).resolves.toHaveLength(1);
    await expect(api.addOrder('t', {
      orderedOn: '2026-12-01',
      items: [{
        productSlug: 'bpc-157', quantity: 2, contentMg: 10, costUsd: 38,
      }],
    })).resolves.toMatchObject({ id: 'o1' });
    await api.orderAction('t', 'o1', 'ship');
    await api.orderAction('t', 'o1', 'receive');
    await api.orderAction('t', 'o1', 'cancel');
    await expect(api.spending('t')).resolves.toMatchObject({ month: { usd: 38 } });
    await expect(api.exchangeRate('t')).resolves.toMatchObject({ rate: 5 });
    await expect(api.sharing('t')).resolves.toMatchObject({ links: [link] });
    await expect(api.shareProtocol('t', 'p1')).resolves.toMatchObject({ token: 'tok' });
    await api.revokeProtocolLink('t', 'l1');
    await expect(api.shareCalendar('t')).resolves.toMatchObject({ token: 'cal' });
    await api.revokeCalendar('t');
    await expect(api.publicProtocolLink('tok')).resolves.toMatchObject({ name: 'BPC-157' });
    await expect(api.publicCalendarFeed('cal')).resolves.toMatchObject({
      days: [{ day: '2026-12-13' }],
    });
    // A revoked public address reads as missing, not as an error.
    await expect(api.publicProtocolLink('gone')).resolves.toBeNull();
    await expect(api.publicCalendarFeed('gone')).resolves.toBeNull();

    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'PATCH /v1/app/protocols/p1/detail',
      'GET /v1/app/protocols/p1/adherence',
      'GET /v1/app/protocols/p1/adjustments',
      'GET /v1/app/progress',
      'GET /v1/app/progress?memberId=m1',
      'PUT /v1/app/progress/2026-12-06',
      'DELETE /v1/app/progress/2026-12-06?memberId=m1',
      'POST /v1/app/progress/2026-12-06/photos',
      'DELETE /v1/app/progress/photos/f1',
      'GET /v1/app/exams',
      'POST /v1/app/exams',
      'PUT /v1/app/exams/e1',
      'DELETE /v1/app/exams/e1',
      'GET /v1/app/exam-proposals',
      'GET /v1/app/exam-proposals?memberId=m1',
      'POST /v1/app/exam-proposals',
      'POST /v1/app/exam-proposals/pr1/confirm',
      'DELETE /v1/app/exam-proposals/pr1',
      'GET /v1/app/orders',
      'POST /v1/app/orders',
      'POST /v1/app/orders/o1/ship',
      'POST /v1/app/orders/o1/receive',
      'POST /v1/app/orders/o1/cancel',
      'GET /v1/app/spending',
      'GET /v1/app/exchange-rate',
      'GET /v1/app/sharing',
      'POST /v1/app/protocols/p1/share',
      'POST /v1/app/sharing/links/l1/revoke',
      'POST /v1/app/sharing/calendar',
      'POST /v1/app/sharing/calendar/revoke',
      'GET /v1/public/protocol-links/tok',
      'GET /v1/public/calendar/cal',
      'GET /v1/public/protocol-links/gone',
      'GET /v1/public/calendar/gone',
    ]);
    expect(calls.filter((call) => !call.url.startsWith('/v1/public'))
      .every((call) => call.auth === 'Bearer t')).toBe(true);
  });
});
