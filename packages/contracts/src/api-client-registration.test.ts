import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';

type Call = { path: string; method: string; auth: string | null; body: unknown };

const me = {
  name: 'Clara Lima',
  council: 'CRN',
  region: 'BR',
  registration: '12345',
  email: 'clara@example.test',
  status: 'pending' as const,
  reason: null,
};
const registration = {
  name: me.name, council: me.council, region: me.region, registration: me.registration,
};

describe('the client of the professional registration and of the granted writes (021, 033)', () => {
  const recorded = (...answers: [number, unknown][]) => {
    const calls: Call[] = [];
    const client = new ApiClient('http://api.test', async (url, init) => {
      calls.push({
        path: url.replace('http://api.test', ''),
        method: init?.method ?? 'GET',
        auth: new Headers(init?.headers).get('authorization'),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      const [status, body] = answers.shift()!;
      return new Response(status === 204 ? null : JSON.stringify(body), { status });
    });
    return { client, calls };
  };

  it('021/FR-021 asks for, corrects, and removes the registration with the token of the account', async () => {
    const { client, calls } = recorded([200, me], [200, me], [204, null]);
    expect(await client.requestProfessional('t', registration)).toMatchObject(me);
    expect(await client.correctRegistration('t', registration)).toMatchObject(me);
    await client.removeProfessional('t', 'my password');
    expect(calls).toEqual([
      {
        path: '/v1/app/professional/request', method: 'POST', auth: 'Bearer t', body: registration,
      },
      {
        path: '/v1/professional/registration', method: 'PUT', auth: 'Bearer t', body: registration,
      },
      {
        path: '/v1/professional/account/removal', method: 'POST', auth: 'Bearer t', body: { password: 'my password' },
      },
    ]);
  });

  it('021/FR-021 an answer outside the contract never reaches the screen', async () => {
    const { client } = recorded([200, { ...me, status: 'unknown' }]);
    await expect(client.requestProfessional('t', registration)).rejects.toThrow();
  });

  it('033/FR-009 writes each granted part of one person', async () => {
    const { client, calls } = recorded([204, null], [204, null], [204, null]);
    const body = { localDay: '2026-12-28', weightKg: 72.5 };
    const record = {
      localDay: '2026-12-28', hunger: 3, energy: 4, digestion: 2, sleepHours: 7.5, note: '',
    };
    const assessment = {
      history: '', allergies: '', restrictions: '', routine: '', reason: 'Peso',
    };
    await client.writeGrantedBody('t', 'g1', body);
    await client.writeGrantedRecord('t', 'g1', record);
    await client.writeGrantedAssessment('t', 'g1', assessment);
    expect(calls.map(({ path, method, body: sent }) => [method, path, sent])).toEqual([
      ['PUT', '/v1/professional/people/g1/body', body],
      ['PUT', '/v1/professional/people/g1/record', record],
      ['PUT', '/v1/professional/people/g1/assessment', assessment],
    ]);
  });
});
