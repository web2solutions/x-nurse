import { describe, expect, it } from 'bun:test';
import SitePagesDesk from './site-pages-desk';

const editor = { operatorId: 'o1', roles: ['catalog editor'], origin: 'test' };

function desk(clearCache: () => Promise<void>) {
  const generated: string[] = [];
  const target = new SitePagesDesk({
    generator: {
      state: async () => 'state',
      generate: async (path) => { generated.push(path); return { status: 'ok' as const }; },
    },
    clearCache,
    clock: { now: () => new Date('2026-12-28T12:00:00Z') },
    saveAudit: async () => {},
  });
  return { target, generated };
}

describe('the generated pages by hand (039/FR-003, FR-004)', () => {
  it('makes the pages after the cache is cleared', async () => {
    const order: string[] = [];
    const { target, generated } = desk(async () => { order.push(`cleared ${generated.length}`); });
    expect(await target.generate(editor, 'all')).toEqual({ status: 'ok' });
    expect([order, generated]).toEqual([['cleared 0'], ['all']]);
  });

  it('makes no page from a cache that could not be cleared, and says so', async () => {
    const { target, generated } = desk(async () => { throw new Error('down'); });
    const refused = { status: 'conflict' as const, code: 'cache_unavailable' as const };
    expect(await target.generate(editor, 'all')).toEqual(refused);
    expect(await target.clear(editor)).toEqual(refused);
    expect(generated).toEqual([]);
  });

  it('refuses another role before anything is cleared', async () => {
    let cleared = false;
    const { target, generated } = desk(async () => { cleared = true; });
    const finance = { ...editor, roles: ['affiliate finance'] };
    expect(await target.generate(finance, 'all')).toEqual({ status: 'denied' });
    expect([cleared, generated]).toEqual([false, []]);
  });
});
