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

  it('AC-019.2 commits recovered rows and checkpoint atomically and resumes only once', () => {
    const { file, requests, closes } = world();
    const batch = {
      file: {
        id: 'test-archive',
        name: 'requests.log.1',
        path: '/test/requests.log.1',
        inode: 1,
        size: 100,
        compressed: false,
      },
      records: [asked({ path: '/restored', requestId: 'c'.repeat(32) })],
      offset: 100,
      delta: {
        ambiguous: 0, malformed: 0, gaps: 0, expired: 0,
      },
      finished: true,
      from: now,
      to: now,
    };
    const checkpoint = requests.commitHistorical(batch);
    expect(checkpoint.stats.imported).toBe(1);
    expect(checkpoint.complete).toBe(true);
    expect(requests.checkpoint('test-archive')).toEqual(checkpoint);
    expect(requests.commitHistorical(batch)).toEqual(checkpoint);
    expect(requests.find(all).total).toBe(1);
    expect(closes).toEqual([]);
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

  it('AC-019.2 rolls back rows and recovery checkpoint together on a failed batch', () => {
    const { file, requests } = world();
    file.exec("CREATE TRIGGER reject_recovery BEFORE INSERT ON replay_checkpoint BEGIN SELECT RAISE(ABORT, 'disk failure'); END");
    expect(() => requests.commitHistorical({
      file: {
        id: 'failed', name: 'requests.log.1', path: '/test/log', inode: 1, size: 100, compressed: false,
      },
      records: [asked({ requestId: 'e'.repeat(32) })],
      offset: 100,
      delta: {
        ambiguous: 0, malformed: 0, gaps: 0, expired: 0,
      },
      finished: true,
      from: now,
      to: now,
    })).toThrow('disk failure');
    expect(requests.find(all).total).toBe(0);
    expect(requests.checkpoint('failed')).toBeNull();
    file.close();
  });

  it('AC-016.3 lists every current block beyond the former 5000-row ceiling', () => {
    const { file, requests } = world();
    const insert = file.query(`INSERT INTO origin
      (network,address,kind,agent,firstAt,lastAt,requests,errors,score,reasons,times,until)
      VALUES (?1,?1,'attack','',?2,?2,0,0,0,'[]',1,?3)`);
    file.transaction(() => {
      Array.from({ length: 5101 }, (_, n) => insert.run(`203.0.${Math.floor(n / 256)}.${n % 256}`, now, now + day));
    })();
    const seen = new Set<string>();
    let before: string | null = null;
    let more = true;
    while (more) {
      const page = requests.listOrigins('closed', before);
      expect(page.total).toBe(5101);
      page.rows.forEach(({ network }) => {
        expect(seen.has(network)).toBe(false);
        seen.add(network);
      });
      more = page.more;
      before = page.next;
    }
    expect(seen.size).toBe(5101);
    expect(requests.view(now, [], true).closedTotal).toBe(5101);
    expect(requests.view(now, [], true).closed.length).toBeLessThanOrEqual(50);
    file.close();
  });

  it('AC-016.3 exposes external enforcement separately from existing HTTP classification', async () => {
    const { file, requests, take } = world();
    await take([{}]);
    const rule = { network: '203.0.113.7', by: 'fail2ban', until: null };
    const origin = requests.origin(rule.network, [rule]);
    expect(origin?.kind).toBe('person');
    expect(origin?.enforcement).toEqual([rule]);
    expect(origin?.retained.count).toBe(1);
    await take([{ address: '2001:db8:1::8' }]);
    const ipv6 = { network: '2001:db8:1::8', by: 'fail2ban', until: null };
    expect(requests.origin(ipv6.network, [ipv6])).toMatchObject({
      network: ipv6.network, retained: { count: 1 }, enforcement: [ipv6], closeTarget: null,
    });
    const group = { network: '2001:db8:1::/64', by: 'nftables', until: null };
    expect(requests.origin('2001:db8:1:0::8', [group])?.enforcement).toEqual([group]);
    expect(requests.origin(group.network, [group])?.closeTarget).toBe(group.network);
    expect(requests.origin('2001:db8:1:0::8', [ipv6])?.enforcement).toEqual([ipv6]);
    expect(requests.origin('2001:db8:1:0::9', [ipv6])?.enforcement).toEqual([]);
    requests.recordReopenFailure(ipv6.network);
    requests.recordReopenFailure('2001:db8:1:0::/64');
    expect(requests.events(ipv6.network).rows).toHaveLength(2);
    expect(requests.events(ipv6.network).rows.map(({ network }) => network))
      .toEqual(expect.arrayContaining([ipv6.network, '2001:db8:1:0::/64']));
    file.close();
  });

  it('AC-019.2 does not retain detector signals from a rolled-back ingestion', async () => {
    const {
      file, requests, take, closes,
    } = world();
    const rows = Array.from({ length: 10 }, () => ({ path: '/v1/auth/login', status: 401 }));
    file.exec("CREATE TRIGGER fail_ingestion BEFORE INSERT ON place BEGIN SELECT RAISE(ABORT, 'storage failed'); END");
    await expect(take(rows)).rejects.toThrow('storage failed');
    expect(requests.find(all).total).toBe(0);
    file.exec('DROP TRIGGER fail_ingestion');
    await take(rows);
    expect(requests.find(all).total).toBe(10);
    expect(requests.origin('203.0.113.7')?.kind).toBe('person');
    expect(closes).toEqual([]);
    file.close();
  });
});
