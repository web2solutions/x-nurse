import { describe, expect, it } from 'bun:test';
import type {
  OperatorSignIn, StackCatalogStore, StackSummary, StackView,
} from '@x-nurse/application';
import PublicNameGuard from './public-name-guard';
import StackController from './stack-controller';
import type { ApiRequest } from './router';

const summary = (slug: string, name = slug): StackSummary => ({
  slug,
  name,
  categories: [],
  risk: null,
  summary: 'Short.',
  weekFrom: 1,
  weekTo: 8,
  span: 'week',
  compounds: 2,
  memberSlugs: ['ostarine'],
  controlStack: false,
});

const view = (row: StackSummary): StackView => ({
  ...row,
  phases: [],
  members: [],
});

function store(rows: StackSummary[]): StackCatalogStore {
  return {
    apply: async () => ({ created: [], updated: [], unchanged: [] }),
    published: async () => rows,
    publishedBySlug: async (slug) => {
      const found = rows.find((row) => row.slug === slug);
      return found ? view(found) : null;
    },
    markControl: async (slug) => rows.some((row) => row.slug === slug),
  };
}

function operators(): OperatorSignIn {
  return {
    session: async (token: string) => (
      token === 'op' ? { id: 'op', email: 'op@example.com', roles: [] } : null
    ),
  } as unknown as OperatorSignIn;
}

const request = (patch: Partial<ApiRequest>): ApiRequest => ({
  method: 'PUT',
  path: '/v1/admin/stacks/recomp/control',
  query: new URLSearchParams(),
  headers: { authorization: 'Bearer op' },
  body: { controlStack: true },
  params: { slug: 'recomp' },
  ...patch,
});

describe('public stacks', () => {
  it('hides a stack whose text matches the name guard', async () => {
    const controller = new StackController(
      store([summary('recomp', 'Recomp'), summary('blocked-name', 'Blocked Name')]),
      new PublicNameGuard(['blocked name']),
      operators(),
      { canManageHarmControl: async () => true },
    );
    expect(await (await controller.list()).body).toEqual({ stacks: [summary('recomp', 'Recomp')] });
    expect((await controller.one('blocked-name')).status).toBe(404);
    expect((await controller.one('recomp')).status).toBe(200);
  });

  it('003/FR-003 refuses a stack mark before reading or writing storage', async () => {
    const controller = new StackController(
      store([]),
      null,
      operators(),
      { canManageHarmControl: async () => false },
    );
    expect((await controller.mark(request({}))).status).toBe(403);
  });

  it('lets the operator mark a control stack and invents no row', async () => {
    const controller = new StackController(
      store([summary('recomp', 'Recomp')]),
      null,
      operators(),
      { canManageHarmControl: async () => true },
    );
    expect((await controller.mark(request({
      headers: { authorization: 'Bearer nope' },
    }))).status).toBe(401);
    expect((await controller.mark(request({ body: {} }))).status).toBe(400);
    expect((await controller.mark(request({ params: { slug: 'missing' } }))).status).toBe(404);
    expect((await controller.mark(request({}))).status).toBe(200);
    expect((await controller.list()).status).toBe(200);
    expect((await controller.one('recomp')).status).toBe(200);
  });
});
