import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';

const item = {
  id: 'i1',
  productId: 'p1',
  productName: 'BPC-157',
  quantityMode: 'mass',
  state: 'sealed',
  totalMg: 10,
  remainingMg: 10,
  concentrationMgPerMl: null,
  volumeMl: null,
  needsReconstitution: true,
  reconstitutedOn: null,
  reconstitutedShelfDays: 60,
  expiresOn: null,
  nickname: null,
  batch: null,
  createdAt: '2026-12-07T10:00:00.000Z',
  finishedAt: null,
};

describe('api client inventory calls (XNU-81)', () => {
  it('sends the customer token to every inventory route', async () => {
    const calls: { url: string; method: string; auth: string | null; body: unknown }[] = [];
    const answers: unknown[] = [{ items: [item] }, { items: [] }, item, item, item, item, item];
    const api = new ApiClient('http://api.test', async (url, init) => {
      calls.push({
        url: url.replace('http://api.test', ''),
        method: init?.method ?? 'GET',
        auth: new Headers(init?.headers).get('authorization'),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return new Response(JSON.stringify(answers.shift()), { status: 200 });
    });
    await expect(api.inventory('t')).resolves.toHaveLength(1);
    await expect(api.inventory('t', true)).resolves.toEqual([]);
    await api.addItem('t', {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    await api.reconstitute('t', 'i1', { volumeMl: 2 });
    await api.openItem('t', 'i1');
    await api.useItem('t', 'i1', 0.5);
    await expect(api.finishItem('t', 'i1')).resolves.toMatchObject({ id: 'i1' });
    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'GET /v1/app/inventory',
      'GET /v1/app/inventory/archive',
      'POST /v1/app/inventory',
      'POST /v1/app/inventory/i1/reconstitute',
      'POST /v1/app/inventory/i1/open',
      'POST /v1/app/inventory/i1/use',
      'POST /v1/app/inventory/i1/finish',
    ]);
    expect(calls.every((call) => call.auth === 'Bearer t')).toBe(true);
    expect(calls[5]!.body).toEqual({ amountMg: 0.5 });
  });
});
