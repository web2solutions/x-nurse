import { describe, expect, it } from 'bun:test';
import type { OperatorSignIn } from '@x-nurse/application';
import type { PostgresCollateralStore, PostgresProductFactStore, PostgresHarmControlStore } from '@x-nurse/adapters';
import HarmControlController from './harm-control-controller';
import type { ApiRequest } from './router';

const stored = {
  id: '11111111-1111-4111-8111-111111111111',
  productSlug: 'testosterona',
  collateral: 'Acne',
  cycle: null,
  complaint: null,
  sex: null,
  mitigation: null,
};

function operators(): OperatorSignIn {
  return {
    session: async (token: string) => (
      token === 'op' ? { id: 'op', email: 'op@example.com', roles: [] } : null
    ),
  } as unknown as OperatorSignIn;
}

const request = (patch: Partial<ApiRequest>): ApiRequest => ({
  method: 'POST',
  path: '/v1/admin/harm-control',
  query: new URLSearchParams(),
  headers: { authorization: 'Bearer op' },
  body: {},
  ...patch,
});

describe('harm control contexts', () => {
  it('003/FR-003 refuses the editor endpoints before reading or writing storage', async () => {
    const controller = new HarmControlController(
      {} as PostgresHarmControlStore,
      operators(),
      { canManageHarmControl: async () => false },
      {} as PostgresCollateralStore,
      {} as PostgresProductFactStore,
    );
    expect((await controller.list(request({}))).status).toBe(403);
    expect((await controller.add(request({ body: stored }))).status).toBe(403);
  });

  it('returns only stored contexts and refuses a bad write', async () => {
    const rows = [stored];
    const store = {
      published: async () => rows,
      list: async () => rows,
      add: async (input: typeof stored) => ({ ...stored, ...input, id: stored.id }),
    } as unknown as PostgresHarmControlStore;
    const knowledge = {
      collaterals: [], evidence: [], paths: [], effects: [], places: [], classes: [],
    };
    const collaterals = {
      published: async () => knowledge,
    } as unknown as PostgresCollateralStore;
    const fact = {
      field: 'plant', value: 'Bulbo', sourceTitle: 'Fonte', sourceUrl: 'https://example.test',
    };
    const facts = {
      published: async (slug: string) => (slug === 'alho' ? [fact] : []),
    } as unknown as PostgresProductFactStore;
    const controller = new HarmControlController(
      store,
      operators(),
      { canManageHarmControl: async () => true },
      collaterals,
      facts,
    );
    expect(await controller.facts('alho')).toEqual({ status: 200, body: { facts: [fact] } });
    expect(await controller.facts('')).toEqual({ status: 200, body: { facts: [] } });
    expect(await controller.collaterals()).toEqual({ status: 200, body: knowledge });
    expect(await (await controller.published()).body).toEqual({ contexts: [stored] });
    expect((await controller.list(request({
      headers: { authorization: 'Bearer nope' },
    }))).status).toBe(401);
    expect((await controller.list(request({}))).status).toBe(200);
    expect((await controller.add(request({ body: {} }))).status).toBe(400);
    const created = await controller.add(request({
      body: {
        productSlug: 'testosterona',
        collateral: 'Acne',
        cycle: null,
        complaint: null,
        sex: null,
        mitigation: null,
      },
    }));
    expect(created.status).toBe(201);
  });
});
