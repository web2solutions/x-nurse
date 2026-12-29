import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { closedHours } from '../../../infra/server/panel/guard.ts';
import { readAsked, type Asked } from '../../../infra/server/panel/origins.ts';
import Requests, { type RequestAsk } from '../../../infra/server/panel/requests.ts';

const day = 86_400_000;
const now = Date.now();
const asked = (change: Partial<Asked> = {}): Asked => ({
  at: now,
  address: '203.0.113.7',
  host: 'example.test',
  method: 'GET',
  path: '/',
  status: 200,
  bytes: 1,
  ms: 5,
  serviceMs: null,
  agent: 'Mozilla/5.0',
  from: '',
  odd: false,
  code: '',
  ...change,
});
const all: RequestAsk = {
  host: null, cause: null, origin: null, network: null, text: '', from: 0, before: null,
};
const world = () => {
  const file = new Database(':memory:', { strict: true });
  const closes: string[] = [];
  const requests = new Requests(file, {
    hosts: ['example.test'],
    country: async () => 'BR',
    names: async () => [],
    close: async (network) => { closes.push(network); return true; },
    closedHours,
    own: [],
  });
  let offset = 0;
  const take = (list: Partial<Asked>[], historical = false) => {
    offset += 1;
    return requests.take(list.map(asked), { name: 'requests', inode: 1, offset }, historical);
  };
  return {
    file, requests, closes, take,
  };
};

describe('040/T-010–013 request investigation (XNU-532, XNU-533)', () => {
  it('AC-009.3 keeps 180 days and does not silently enforce a row-id cap', async () => {
    const { file, requests, take } = world();
    await take([{ at: now - 40 * day }, { at: now - 179 * day }, { at: now - 181 * day }]);
    file.query('UPDATE request SET id = 1000002 WHERE id = 1').run();
    requests.prune(now);
    expect(requests.find(all).total).toBe(2);
    requests.prune(now + 181 * day);
    expect(requests.find(all).total).toBe(0);
    file.close();
  });

  it('AC-009.3 retains request evidence when the enforcement origin expires', async () => {
    const { file, requests, take } = world();
    await take([{ at: now - 120 * day, path: '/retained' }]);
    await requests.settle(now);
    requests.prune(now);
    expect(requests.find(all).rows[0]).toMatchObject({ path: '/retained', country: 'BR' });
    file.close();
  });

  it('AC-009.2 fixes the snapshot and exclusive end through equal-time pages and late arrivals', async () => {
    const { file, requests, take } = world();
    await take(Array.from({ length: 250 }, (_, index) => ({ at: now, path: `/page/${index}` })));
    await take([{ at: now + 1, path: '/end' }]);
    const query = { ...all, from: now, to: now + 1 };
    const first = requests.find(query);
    expect(first.total).toBe(250);
    expect(first.rows).toHaveLength(100);
    await take([{ at: now, path: '/arrived-late' }]);
    const rows = [...first.rows];
    let page = first;
    while (page.more) {
      const before = page.rows.at(-1)?.id;
      if (before === undefined) throw new Error('A nonempty next page needs a cursor.');
      page = requests.find({ ...query, before, snapshot: first.snapshot });
      expect(page.total).toBe(250);
      rows.push(...page.rows);
    }
    expect(new Set(rows.map(({ id }) => id)).size).toBe(250);
    expect(rows.some(({ path }) => path === '/end' || path === '/arrived-late')).toBe(false);
    expect(requests.find(query).total).toBe(251);
    expect(() => requests.find({ ...query, host: 'other.test', snapshot: first.snapshot })).toThrow();
    file.close();
  });

  it('AC-016.1 matches the exact evidence path and loads a request by identifier', async () => {
    const { file, requests, take } = world();
    await take([{ path: '/foods' }, { path: '/foods/other' }]);
    const found = requests.find({ ...all, path: '/foods' });
    expect(found.total).toBe(1);
    const row = found.rows[0];
    if (!row) throw new Error('Expected the matching request.');
    expect(requests.request(row.id)?.path).toBe('/foods');
    expect(requests.request(999999)).toBeNull();
    file.close();
  });

  it('AC-010.3 still detects encoded probes while retaining their original path', async () => {
    const {
      file, requests, closes, take,
    } = world();
    await take([{ path: '/%2eenv', status: 200 }, { path: '/%252egit/config', status: 200 }]);
    expect(closes).toHaveLength(1);
    expect(requests.find(all).rows.map(({ path: original }) => original)).toContain('/%2eenv');
    file.close();
  });

  it('AC-019.1 preserves dated classification and action events after reopening', async () => {
    const { file, requests, take } = world();
    await take([{ path: '/.env', status: 404 }, { path: '/wp-login.php', status: 404 }]);
    expect(requests.origin('203.0.113.7')?.kind).toBe('attack');
    const historical = requests.find(all).rows.map(({ kind }) => kind);
    requests.reopen('203.0.113.7');
    const events = requests.events('203.0.113.7').rows;
    expect(events.map(({ action }) => action)).toEqual(expect.arrayContaining(['classified', 'closed', 'reopened']));
    expect(events.some(({ reasons }) => reasons.some((reason) => reason.includes('/.env')))).toBe(true);
    expect(requests.find(all).rows.map(({ kind }) => kind)).toEqual(historical);
    file.close();
  });

  it('AC-019.2 never closes an origin while replaying history and deduplicates request IDs', async () => {
    const {
      file, requests, closes, take,
    } = world();
    const rows = [
      { path: '/.env', requestId: 'a'.repeat(32) },
      { path: '/wp-login.php', requestId: 'b'.repeat(32) },
    ];
    await take(rows, true);
    await take(rows, true);
    expect(closes).toEqual([]);
    expect(requests.find(all).total).toBe(2);
    expect(requests.origin('203.0.113.7')?.kind).not.toBe('attack');
    file.close();
  });

  it('AC-010.3 distinguishes original paths from ambiguous rewritten legacy paths', async () => {
    const {
      file, closes, take,
    } = world();
    const line = (path: string, v?: number) => JSON.stringify({
      at: String(now / 1000),
      address: '203.0.113.7',
      host: 'example.test',
      path,
      method: 'GET',
      status: '200',
      agent: 'Mozilla/5.0',
      ...(v === undefined ? {} : { v }),
    });
    const legacy = readAsked(line('/current/apps/site/.next/static/chunks/a.js'));
    const original = readAsked(line('/_next/static/chunks/a.js?token=not-retained', 2));
    expect(legacy?.pathSource).toBe('legacy-internal');
    expect(original?.path).toBe('/_next/static/chunks/a.js');
    await take([legacy ?? {}, { ...legacy, path: '/current/apps/site/.next/static/chunks/b.js' }]);
    expect(closes).toEqual([]);
    await take([{ path: '/.env', status: 200 }, { path: '/.git/config', status: 200 }]);
    expect(closes).toHaveLength(1);
    file.close();
  });
});
