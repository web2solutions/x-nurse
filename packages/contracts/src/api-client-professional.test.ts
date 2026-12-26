import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';

// 021, delivery 3: which route, method, token, and body each call of the client uses, and that an
// answer outside the contract never reaches a screen.

type Call = { url: string; method: string; auth: string | null; body: unknown };

/** A client whose fetch records each call and answers from the queue. */
function client(answers: [number, unknown][]) {
  const calls: Call[] = [];
  const api = new ApiClient('http://api.test', async (url, init) => {
    calls.push({
      url: url.replace('http://api.test', ''),
      method: init?.method ?? 'GET',
      auth: new Headers(init?.headers).get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    const [status, body] = answers.shift()!;
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
  return { api, calls };
}

const at = '2026-12-19T12:00:00.000Z';
const registration = {
  name: 'Clara Lima', council: 'CRN', region: '3', registration: '12345',
};
const grant = {
  id: 'g1',
  state: 'invited' as const,
  sections: ['diary' as const],
  periodDays: 90 as const,
  createdAt: at,
  inviteExpiresAt: at,
  professional: null,
  confirmedAt: null,
  expiresAt: null,
  endedAt: null,
};
const me = {
  ...registration, email: 'clara@example.test', status: 'pending' as const, reason: null,
};
const listing = {
  ...me, id: 'p1', secondFactor: true, createdAt: at, decidedAt: null, decidedBy: null,
};
const person = {
  id: 'g1', name: 'Ana', sections: ['body' as const], expiresAt: at,
};
const view = {
  person,
  today: '2026-12-19',
  from: '2026-12-13',
  to: '2026-12-19',
  content: { section: 'body' as const, weights: [], measurements: [] },
};
const session = {
  status: 'signed_in', token: 's1', operatorId: 'p1', email: me.email, roles: [],
};

describe('api client calls of the professional access (021/FR-020 to FR-028)', () => {
  it('sends the member token to the grants', async () => {
    const read = {
      id: 'r1', professionalName: 'Clara', section: 'diary', readAt: at,
    };
    const { api, calls } = client([
      [200, { grants: [grant] }],
      [201, { token: 'invite', grant }],
      [204, null], [204, null], [204, null], [204, null],
      [200, { reads: [read] }],
    ]);
    expect(await api.nutritionGrants('m')).toEqual([grant]);
    const input = { sections: ['diary' as const], periodDays: 90 as const };
    expect(await api.inviteProfessional('m', input)).toEqual({ token: 'invite', grant });
    await api.confirmGrant('m', 'g1');
    await api.renewGrant('m', 'g1', 30);
    await api.setGrantSections('m', 'g1', ['plan']);
    await api.endGrant('m', 'g1');
    expect(await api.grantReads('m')).toEqual([read as typeof read & { section: 'diary' }]);
    const root = '/v1/app/nutrition/professionals';
    expect(calls.map(({ method, url, body }) => [method, url, body])).toEqual([
      ['GET', root, null],
      ['POST', root, input],
      ['PUT', `${root}/g1/confirmation`, {}],
      ['PUT', `${root}/g1/period`, { periodDays: 30 }],
      ['PUT', `${root}/g1/sections`, { sections: ['plan'] }],
      ['DELETE', `${root}/g1`, {}],
      ['GET', '/v1/app/nutrition/professional-reads', null],
    ]);
    expect(calls.every(({ auth }) => auth === 'Bearer m')).toBe(true);
  });

  it('opens the account without a token and then uses its own', async () => {
    const { api, calls } = client([
      [202, {}], [202, {}], [204, null],
      [200, { csrfToken: null }],
      [200, { status: 'code_required' }],
      [200, session],
      [200, me], [200, me],
      [204, null],
      [200, { people: [person] }],
      [200, view], [200, view],
      [204, null], [204, null],
    ]);
    await api.professionalSignUp({ ...registration, email: me.email });
    await api.professionalPasswordLink(me.email);
    await api.professionalSetPassword('link', 'uma frase longa');
    expect(await api.professionalSignIn({ email: me.email, password: 'uma frase longa' }))
      .toEqual({ status: 'code_required' });
    expect(await api.professionalEnroll('ticket', '123456')).toMatchObject({ token: 's1' });
    expect(await api.professionalMe('s1')).toEqual(me);
    expect(await api.correctRegistration('s1', registration)).toEqual(me);
    await api.acceptGrant('s1', 'invite');
    expect(await api.grantedPeople('s1')).toEqual([person]);
    expect(await api.grantedSection('s1', 'g1', 'body')).toEqual(view);
    await api.grantedSection('s1', 'g1', 'diary', '2026-12-07');
    await api.removeProfessional('s1', 'uma frase longa');
    await api.professionalSignOut('s1');
    expect(calls.map(({ method, url }) => `${method} ${url.replace('/v1/professional/', '')}`))
      .toEqual([
        'POST sign-up', 'POST password-link', 'POST password', 'GET auth/device',
        'POST auth/sign-in', 'POST auth/enroll', 'GET me', 'PUT registration', 'POST invitations',
        'GET people',
        'GET people/g1/body', 'GET people/g1/diary?from=2026-12-07', 'POST account/removal',
        'POST auth/sign-out',
      ]);
    expect(calls.map(({ auth }) => auth))
      .toEqual([...Array(6).fill(null), ...Array(8).fill('Bearer s1')]);
    expect(calls[8]!.body).toEqual({ token: 'invite' });
  });

  it('lists, decides, and resets on the support desk', async () => {
    const { api, calls } = client([
      [200, { professionals: [listing] }], [200, { professionals: [] }],
      [200, { ...listing, status: 'refused', reason: 'Registro não encontrado.' }],
      [200, { ...listing, secondFactor: false }],
    ]);
    expect(await api.adminProfessionals('o', null)).toEqual([listing]);
    expect(await api.adminProfessionals('o', 'pending')).toEqual([]);
    const decision = { status: 'refused' as const, reason: 'Registro não encontrado.' };
    expect((await api.adminDecideProfessional('o', 'p1', decision)).status).toBe('refused');
    expect((await api.adminResetProfessionalFactor('o', 'p1', 'Perdeu o celular.')).secondFactor)
      .toBe(false);
    const root = '/v1/admin/professionals';
    expect(calls.map(({ method, url, body }) => [method, url, body])).toEqual([
      ['GET', root, null],
      ['GET', `${root}?status=pending`, null],
      ['PUT', `${root}/p1/decision`, decision],
      ['DELETE', `${root}/p1/second-factor`, { reason: 'Perdeu o celular.' }],
    ]);
  });

  it('reports a refusal by its code and refuses a section it does not know', async () => {
    const { api } = client([
      [404, { code: 'not_found', fields: [] }],
      [200, { ...view, content: { section: 'lab-results', results: [] } }],
    ]);
    const refusal = await api.grantedSection('s1', 'g1', 'body').catch((error: unknown) => error);
    expect(refusal).toMatchObject({ status: 404, code: 'not_found' });
    expect(await api.grantedSection('s1', 'g1', 'body').then(() => 'shown', () => 'refused'))
      .toBe('refused');
  });
});

describe('api client calls of the meal photo (021/FR-010 to FR-013)', () => {
  it('asks, accepts the notice, and proposes without saving', async () => {
    const access = { available: true, accepted: false, left: 10 };
    const proposal = {
      foods: [{
        name: 'Arroz', food: null, grams: null, confident: false,
      }],
    };
    const { api, calls } = client([
      [200, access], [200, { ...access, accepted: true }], [200, proposal],
    ]);
    expect(await api.mealPhotoAccess('m')).toEqual(access);
    expect((await api.acceptMealPhoto('m', true)).accepted).toBe(true);
    expect(await api.proposeMeal('m', 'aGk=')).toEqual(proposal);
    expect(calls.map(({ method, body }) => [method, body])).toEqual([
      ['GET', null], ['PUT', { accepted: true }], ['POST', { dataBase64: 'aGk=' }],
    ]);
  });
});

describe('api client calls of the alerts (001/FR-025, FR-047; 002/FR-011)', () => {
  it('reads the feed, the preference, and the devices', async () => {
    const preference = {
      enabled: true, windowStart: '08:00', windowEnd: '22:00', leadMinutes: 15,
    };
    const device = {
      id: 'd1', platform: 'web' as const, createdAt: at, lastSeenAt: at, invalidAt: null,
    };
    const { api, calls } = client([
      [200, { facts: [] }], [200, preference], [200, preference], [200, { publicKey: null }],
      [200, { devices: [device] }], [201, { devices: [device] }], [204, null],
    ]);
    expect(await api.feed('m', '2026-12-19')).toEqual({ facts: [] });
    expect(await api.alertPreference('m')).toEqual(preference);
    expect(await api.saveAlertPreference('m', preference)).toEqual(preference);
    expect(await api.pushKey()).toBeNull();
    expect(await api.devices('m')).toEqual([device]);
    const input = {
      endpoint: 'https://push.example.test/1', keys: { p256dh: 'a', auth: 'b' }, platform: 'web' as const,
    };
    expect(await api.registerDevice('m', input)).toEqual([device]);
    await api.removeDevice('m', 'd1');
    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'GET /v1/feed?day=2026-12-19', 'GET /v1/alerts/preference', 'PUT /v1/alerts/preference',
      'GET /v1/alerts/push-key', 'GET /v1/devices', 'POST /v1/devices', 'DELETE /v1/devices/d1',
    ]);
    expect(calls[3]!.auth).toBeNull();
  });
});

it('025/FR-015 authenticates operator invitation actions and sends only required fields', async () => {
  const { api, calls } = client([[202, null], [202, null], [204, null]]);
  const email = 'invite@example.test';
  const input = {
    email, name: 'Clara', registration: '12345', kind: 'nutritionist', country: 'BR', authority: 'CRN',
  };
  await api.adminInviteProfessional('op', input);
  await api.adminResendProfessionalInvitation('op', email);
  await api.adminRevokeProfessionalInvitation('op', email);
  expect(calls).toEqual([
    {
      url: '/v1/admin/professional-invitations', method: 'POST', auth: 'Bearer op', body: input,
    },
    {
      url: '/v1/admin/professional-invitations/resend', method: 'POST', auth: 'Bearer op', body: { email },
    },
    {
      url: '/v1/admin/professional-invitations/revoke', method: 'POST', auth: 'Bearer op', body: { email },
    },
  ]);
});
