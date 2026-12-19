import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';

const protocol = {
  id: 'p1',
  productId: 'prod1',
  itemId: 'i1',
  name: 'BPC-157',
  doseMg: 0.25,
  frequency: 'daily',
  weekday: null,
  times: ['08:00'],
  state: 'active',
  startedOn: '2026-12-07',
  endedOn: null,
  memberId: null,
  memberEmail: null,
  kind: 'explicit',
};

const dose = {
  id: 'd1',
  protocolId: 'p1',
  itemId: 'i1',
  name: 'BPC-157',
  dueOn: '2026-12-07',
  dueTime: '08:00',
  doseMg: 0.25,
  state: 'pending',
  usageLogId: null,
  origin: null,
  note: null,
};

const windowRow = {
  id: 'w1',
  memberId: null,
  name: 'Manhã',
  startsAt: '00:00',
  endsAt: '12:00',
  position: 0,
};

describe('api client schedule calls (XNU-81)', () => {
  it('sends the customer token to every protocol and dose route', async () => {
    const calls: { url: string; method: string; auth: string | null }[] = [];
    const answers: unknown[] = [
      { protocols: [protocol] }, protocol, protocol, protocol, protocol, protocol,
      protocol,
      { day: '2026-12-07', doses: [dose], earlier: [] }, dose, dose, dose, dose,
      { deductedMg: 0.5, confirmed: true },
      { windows: [windowRow], own: false }, { windows: [windowRow] }, { windows: [windowRow] },
      { decided: 2, left: 0 }, { decided: 0, left: 1 },
    ];
    const api = new ApiClient('http://api.test', async (url, init) => {
      calls.push({
        url: url.replace('http://api.test', ''),
        method: init?.method ?? 'GET',
        auth: new Headers(init?.headers).get('authorization'),
      });
      return new Response(JSON.stringify(answers.shift()), { status: 200 });
    });
    await expect(api.protocols('t')).resolves.toHaveLength(1);
    await api.addProtocol('t', {
      itemId: 'i1', doseMg: 0.25, frequency: 'daily', times: ['08:00'],
    });
    await api.editProtocol('t', 'p1', {
      itemId: 'i1', doseMg: 0.25, frequency: 'daily', times: ['08:00'],
    });
    await api.protocolState('t', 'p1', 'pause');
    await api.protocolState('t', 'p1', 'resume');
    await api.protocolState('t', 'p1', 'complete');
    await expect(api.copyProtocol('t', 'p1', '00000000-0000-4000-8000-0000000000b1'))
      .resolves.toMatchObject({ id: 'p1' });
    await expect(api.today('t')).resolves.toMatchObject({ day: '2026-12-07' });
    await api.decideDose('t', 'd1', 'confirm');
    await api.decideDose('t', 'd1', 'reject');
    await expect(api.decideDose('t', 'd1', 'undo')).resolves.toMatchObject({ id: 'd1' });
    await api.editDose('t', 'd1', { doseMg: 0.5, unit: 'mg', note: 'ajustada' });
    await expect(api.recordBatch('t', { itemId: 'i1', amountsMg: [0.2, 0.3] }))
      .resolves.toEqual({ deductedMg: 0.5, confirmed: true });
    await expect(api.windows('t')).resolves.toMatchObject({ own: false });
    await api.saveWindows('t', [{ name: 'Manhã', startsAt: '00:00', endsAt: '12:00' }]);
    await api.saveGroupWindows('t', [{ name: 'Dia', startsAt: '06:00', endsAt: '24:00' }]);
    await expect(api.decideWindow('t', 'w1', 'confirm')).resolves.toEqual({ decided: 2, left: 0 });
    await api.decideWindow('t', 'w1', 'reject');
    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'GET /v1/app/protocols',
      'POST /v1/app/protocols',
      'PATCH /v1/app/protocols/p1',
      'POST /v1/app/protocols/p1/pause',
      'POST /v1/app/protocols/p1/resume',
      'POST /v1/app/protocols/p1/complete',
      'POST /v1/app/protocols/p1/copy',
      'GET /v1/app/today',
      'POST /v1/app/doses/d1/confirm',
      'POST /v1/app/doses/d1/reject',
      'POST /v1/app/doses/d1/undo',
      'PATCH /v1/app/doses/d1',
      'POST /v1/app/doses/batch',
      'GET /v1/app/windows',
      'PUT /v1/app/windows',
      'PUT /v1/app/group/windows',
      'POST /v1/app/windows/w1/confirm',
      'POST /v1/app/windows/w1/reject',
    ]);
    expect(calls.every((call) => call.auth === 'Bearer t')).toBe(true);
  });

  it('sends the combined injection with its doses, site, and note (001/FR-039)', async () => {
    const calls: { url: string; method: string; auth: string | null; body: unknown }[] = [];
    const taken = {
      ...dose,
      state: 'taken',
      usageLogId: 'log-1',
      injectionGroupId: '11111111-1111-4111-8111-111111111111',
    };
    const api = new ApiClient('http://api.test', async (url, init) => {
      calls.push({
        url: url.replace('http://api.test', ''),
        method: init?.method ?? 'GET',
        auth: new Headers(init?.headers).get('authorization'),
        body: JSON.parse(String(init?.body ?? '{}')) as unknown,
      });
      return new Response(JSON.stringify({
        doses: [taken, { ...taken, id: 'd2', usageLogId: 'log-2' }],
      }), { status: 200 });
    });
    const doses = await api.confirmCombined(
      't',
      ['00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000d2'],
      '00000000-0000-4000-8000-0000000000e1',
      'nota do shot',
    );
    expect(calls).toEqual([{
      url: '/v1/app/doses/combined-injection',
      method: 'POST',
      auth: 'Bearer t',
      body: {
        doseIds: [
          '00000000-0000-4000-8000-0000000000d1',
          '00000000-0000-4000-8000-0000000000d2',
        ],
        siteId: '00000000-0000-4000-8000-0000000000e1',
        note: 'nota do shot',
      },
    }]);
    expect(doses).toHaveLength(2);
    expect(doses[0]!.injectionGroupId).toBe('11111111-1111-4111-8111-111111111111');
    expect(doses[1]!.injectionGroupId).toBe(doses[0]!.injectionGroupId);
  });

  it('sends titration phases on edit and surfaces them on parse (001/FR-016, AC-016.1)', async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const phased = {
      ...protocol,
      phases: [
        { doseMg: 0.25, endAfterDoses: 1, endOn: null },
        { doseMg: 0.75, endAfterDoses: null, endOn: '2027-12-31' },
      ],
    };
    const api = new ApiClient('http://api.test', async (url, init) => {
      calls.push({
        url: url.replace('http://api.test', ''),
        method: init?.method ?? 'GET',
        body: JSON.parse(String(init?.body ?? '{}')) as unknown,
      });
      return new Response(JSON.stringify(phased), { status: 200 });
    });
    const saved = await api.editProtocol('t', 'p1', {
      itemId: 'i1',
      doseMg: 0.5,
      frequency: 'daily',
      times: ['08:00'],
      phases: phased.phases,
    });
    expect(calls).toEqual([{
      url: '/v1/app/protocols/p1',
      method: 'PATCH',
      body: {
        itemId: 'i1',
        doseMg: 0.5,
        frequency: 'daily',
        times: ['08:00'],
        phases: phased.phases,
      },
    }]);
    expect(saved.phases).toEqual(phased.phases);
  });
});
