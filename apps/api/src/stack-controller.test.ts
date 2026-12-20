import { describe, expect, it } from 'bun:test';
import type { StackCatalogStore, StackSummary, StackView } from '@x-nurse/application';
import PublicNameGuard from './public-name-guard';
import StackController from './stack-controller';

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
  };
}

describe('public stacks', () => {
  it('hides a stack whose text matches the name guard', async () => {
    const controller = new StackController(
      store([summary('recomp', 'Recomp'), summary('blocked-name', 'Blocked Name')]),
      new PublicNameGuard(['blocked name']),
    );
    expect(await (await controller.list()).body).toEqual({ stacks: [summary('recomp', 'Recomp')] });
    expect((await controller.one('blocked-name')).status).toBe(404);
    expect((await controller.one('recomp')).status).toBe(200);
  });
});
