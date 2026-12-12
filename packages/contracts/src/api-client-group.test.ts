import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';

const settings = { name: 'Casa', timeZone: 'America/Sao_Paulo', confirmationMode: 'assume' } as const;

describe('api client group calls (XNU-81, 001/FR-003)', () => {
  it('reads and saves the group settings with the customer token', async () => {
    const calls: string[] = [];
    const api = new ApiClient('http://api.test', async (url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${url.replace('http://api.test', '')} ${new Headers(init?.headers).get('authorization')} ${String(init?.body ?? '')}`);
      return new Response(JSON.stringify(settings), { status: 200 });
    });
    await expect(api.groupSettings('t')).resolves.toEqual(settings);
    await expect(api.saveGroupSettings('t', settings)).resolves.toEqual(settings);
    expect(calls).toEqual([
      'GET /v1/app/group Bearer t ',
      `PUT /v1/app/group Bearer t ${JSON.stringify(settings)}`,
    ]);
  });
});
