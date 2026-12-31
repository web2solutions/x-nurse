import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import ActionJournal, { type EventRow } from '../../../infra/server/panel/action-journal.ts';
import { askOf } from '../../../infra/server/panel/asks.ts';
import {
  followsPeriod, hasOwnPeriod, stepOf, withoutOwnPeriod,
} from '../../../infra/server/panel/client/shell/period.ts';
import { isHere } from '../../../infra/server/panel/client/shell/route.ts';
import { sameCommit } from '../../../infra/server/panel/client/words.ts';
import { closedHours } from '../../../infra/server/panel/guard.ts';
import History from '../../../infra/server/panel/history.ts';
import type { Asked } from '../../../infra/server/panel/origins.ts';
import RequestHours from '../../../infra/server/panel/request-hours.ts';
import Requests, { type RequestAsk } from '../../../infra/server/panel/requests.ts';

const hour = 3_600_000;
const day = 24 * hour;
const now = Date.now();
const world = () => {
  const file = new Database(':memory:', { strict: true });
  const requests = new Requests(file, {
    hosts: ['example.test'],
    country: async () => 'BR',
    names: async () => [],
    close: async () => true,
    closedHours,
    own: [],
  });
  let offset = 0;
  const take = (list: Partial<Asked>[]) => {
    offset += 1;
    return requests.take(list.map((change) => ({
      at: now, address: '203.0.113.7', host: 'example.test', method: 'GET', path: '/', status: 200, bytes: 1, ms: 5, serviceMs: null, agent: 'Mozilla/5.0', from: '', odd: false, code: '', ...change,
    })), { name: 'requests', inode: 1, offset });
  };
  const history = new History(file);
  const block = (network: string, at: number) => file.query(
    "INSERT INTO origin_event (at, network, action, kind, reasons, until, by) VALUES (?, ?, 'closed', 'attack', '[\"/.env\"]', ?, 'painel')",
  ).run(at, network, at + day);
  return {
    file, requests, take, history, block, journal: new ActionJournal(file),
  };
};
const all: RequestAsk = {
  host: null, cause: null, origin: null, network: null, text: '', from: 0, before: null,
};

describe('lists of a period (040/FR-032, AC-032.1)', () => {
  it('lists who was blocked in the period, the last one first, with the time', () => {
    const { requests, block } = world();
    block('203.0.113.1', now - 10 * 60_000);
    block('203.0.113.2', now - 5 * hour);
    block('203.0.113.3', now - 6 * day);
    block('203.0.113.3', now - 3 * hour);
    const since = (length: number) => requests.listOriginsSince('closed', now - length, null);
    expect(since(hour).rows.map(({ network }) => network)).toEqual(['203.0.113.1']);
    expect(since(day).rows.map(({ network, closedAt }) => [network, closedAt])).toEqual([
      ['203.0.113.1', now - 10 * 60_000], ['203.0.113.3', now - 3 * hour], ['203.0.113.2', now - 5 * hour],
    ]);
    expect(since(7 * day).total).toBe(3);
    expect(since(hour).rows[0]).toMatchObject({ reasons: ['/.env'], closedBy: 'painel' });
  });

  it('gives every blocked origin once over the pages, also with equal times', () => {
    const { requests, block } = world();
    Array.from({ length: 230 }, (_, index) => block(`203.0.${Math.floor(index / 200)}.${index % 200}`, now - hour));
    const seen: string[] = [];
    let before: string | null = null;
    do {
      const page = requests.listOriginsSince('closed', now - day, before);
      seen.push(...page.rows.map(({ network }) => network));
      expect(page.total).toBe(230);
      before = page.more ? page.next : null;
    } while (before !== null);
    expect(seen).toHaveLength(230);
    expect(new Set(seen).size).toBe(230);
    expect(() => requests.listOriginsSince('closed', 0, 'not-a-place')).toThrow();
  });

  it('divides the history by period and by kind, and loses nothing between pages', () => {
    const { history, block, journal } = world();
    history.mark(now - 2 * hour, 'release', 'abcdef12');
    history.mark(now - 3 * hour, 'incident', 'site');
    journal.record('origin-open', { networks: ['203.0.113.7'] }, { ok: true, message: '' }, null, now - 4 * hour);
    journal.record('backup', null, { ok: true, message: '' }, null, now - 3 * day);
    Array.from({ length: 120 }, (_, index) => block(`203.0.113.${index}`, now - 5 * hour));
    const copies = [{ at: now - 6 * hour }];
    const ask = { from: now - day, to: now + 1, before: null };
    const kinds = (group: Parameters<ActionJournal['happened']>[0]['group']) => {
      const page = journal.happened({ ...ask, group }, copies);
      return [page.total, [...new Set(page.rows.map(({ kind }) => kind))]];
    };
    expect(kinds('releases')).toEqual([1, ['release']]);
    expect(kinds('incidents')).toEqual([1, ['incident']]);
    expect(kinds('actions')).toEqual([1, ['action']]);
    expect(kinds('backups')).toEqual([1, ['backup']]);
    expect(kinds('guard')).toEqual([121, ['action', 'closed']]);
    const rows: EventRow[] = [];
    let before: string | null = null;
    do {
      const page = journal.happened({ ...ask, group: 'all', before }, copies);
      rows.push(...page.rows);
      expect(page.total).toBe(124);
      before = page.more ? page.next : null;
    } while (before !== null);
    expect(new Set(rows.map(({ id }) => id)).size).toBe(124);
    expect(journal.happened({ ...ask, group: 'all', from: now - 7 * day }, copies).total).toBe(125);
  });

  it('gives every event once, when more than one page of them has the same time', () => {
    const { journal, block } = world();
    Array.from({ length: 501 }, (_, index) => block(`203.0.${Math.floor(index / 200)}.${index % 200}`, now - hour));
    Array.from({ length: 30 }, (_, index) => block(`203.0.113.${index}`, now - 2 * hour));
    const seen: string[] = [];
    let before: string | null = null;
    do {
      const page = journal.happened({
        group: 'guard', from: now - day, to: now + 1, before,
      }, []);
      expect(page.total).toBe(531);
      expect(page.rows.length).toBeGreaterThan(0);
      seen.push(...page.rows.map(({ id }) => id));
      before = page.more ? page.next : null;
    } while (before !== null);
    expect(seen).toHaveLength(531);
    expect(new Set(seen).size).toBe(531);
  });
});

describe('the numbers of a period (040/FR-032, AC-032.3)', () => {
  it('counts only what is inside, and opens exactly what it counted', async () => {
    const { requests, take } = world();
    await take([
      { path: '/now' }, { path: '/slow', status: 504 }, { path: '/broken', status: 500 },
      { at: now - 3 * day, path: '/old', status: 500 },
    ]);
    const count = async (length: number) => (await requests.traffic(now - length, now + 1))
      .causes.reduce((sum, { count: each }) => sum + each, 0);
    expect(await count(hour)).toBe(3);
    expect(await count(7 * day)).toBe(4);
    const ours = (await requests.traffic(now - hour, now + 1)).causes
      .filter(({ cause }) => ['failed', 'late', 'broken-link'].includes(cause))
      .reduce((sum, { count: each }) => sum + each, 0);
    expect(ours).toBeGreaterThan(0);
    const opened = requests.find({
      ...all, cause: 'ours', from: now - hour, to: now + 1,
    });
    expect(opened.total).toBe(ours);
    expect(opened.rows).toHaveLength(ours);
    expect((await requests.traffic(now - hour, now + 1)).worst.map(({ path: each }) => each)).not.toContain('/old');
  });

  it('counts every failure of a period, also when an hour has very many of them', async () => {
    const { file, requests, take } = world();
    const [first, second] = [now - 5 * hour, now - 3 * hour];
    const failed = (at: number, asked: string, count: number) => Array.from(
      { length: count },
      () => ({
        at, path: asked, status: 502, ms: 5,
      }),
    );
    // In each hour 210 others fail more than the path that fails most in the whole period.
    take([
      ...Array.from({ length: 210 }, (_, index) => failed(first, `/first-${index}`, 3)).flat(),
      ...failed(first, '/most', 2),
    ]);
    take([
      ...Array.from({ length: 210 }, (_, index) => failed(second, `/second-${index}`, 3)).flat(),
      ...failed(second, '/most', 2),
    ]);
    const [from, to] = [now - day, now + 1];
    // Two screens can ask at the same time, and neither counts what the other one does.
    const [{ worst }, again] = await Promise.all([
      requests.traffic(from, to), requests.traffic(from, to),
    ]);
    expect(again.worst).toEqual(worst);
    expect(file.query('SELECT count(*) AS count FROM fault_count').get()).toEqual({ count: 0 });
    expect(worst).toHaveLength(10);
    expect(worst[0]).toMatchObject({ path: '/most', count: 4 });
    worst.forEach(({
      host, path: each, cause, count,
    }) => expect(requests.find({
      ...all, host, path: each, cause, from, to,
    }).total).toBe(count));
  });

  it('counts the failures of the same requests as the totals beside them', async () => {
    const { requests, take } = world();
    const at = now - 3 * hour;
    const failed = (asked: string, count: number) => Array.from({ length: count }, () => ({
      at, path: asked, status: 502, ms: 5,
    }));
    take([
      ...Array.from({ length: 210 }, (_, index) => failed(`/lost-${index}`, 1)).flat(),
      ...failed('/most', 2),
    ]);
    const before = await requests.traffic(now - day, now + 1);
    expect(before.worst[0]).toMatchObject({ path: '/most', count: 2 });
    // These arrive late, for an hour whose totals are still kept.
    take(failed('/late', 400));
    const after = await requests.traffic(now - day, now + 1);
    expect(after.causes).toEqual(before.causes);
    expect(after.worst).toEqual(before.worst);
    requests.forgetHours();
    const read = await requests.traffic(now - day, now + 1);
    expect(read.worst[0]).toMatchObject({ path: '/late', count: 400 });
  });

  it('counts every address that opens within an hour, and names the first', () => {
    const { file, requests } = world();
    const insert = file.query(`INSERT INTO origin
      (network,address,kind,agent,firstAt,lastAt,requests,errors,score,reasons,times,until)
      VALUES (?1,?1,'attack','',?2,?2,0,0,0,'[]',1,?3)`);
    Array.from({ length: 70 }, (_, index) => insert.run(`203.0.113.${index}`, now, now + (index + 1) * 30_000));
    Array.from({ length: 80 }, (_, index) => insert.run(`203.0.112.${index}`, now, now + day));
    expect(requests.view(now, [], true).opening).toEqual({
      total: 70, first: { network: '203.0.113.0', until: now + 30_000 },
    });
  });

  it('waits for the last rule of an address that two of them block', () => {
    const { file, requests } = world();
    file.query(`INSERT INTO origin
      (network,address,kind,agent,firstAt,lastAt,requests,errors,score,reasons,times,until)
      VALUES ('203.0.113.9','203.0.113.9','attack','',?1,?1,0,0,0,'[]',1,?2)`).run(now, now + day);
    const banned = [
      { network: '203.0.113.9', until: now + 600_000, by: 'sshd' },
      { network: '203.0.113.8', until: now + 900_000, by: 'sshd' },
      { network: '203.0.113.8', until: null, by: 'recidive' },
    ];
    const { opening } = requests.view(now, banned, true);
    const listed = requests.listOrigins('closed', null, banned).rows
      .filter(({ enforcement }) => {
        const until = Math.max(0, ...enforcement.map((rule) => rule.until ?? 0));
        return until > now && until - now <= hour;
      }).map(({ network }) => network);
    expect(opening).toEqual({ total: 1, first: { network: '203.0.113.8', until: now + 900_000 } });
    expect(listed).toEqual(['203.0.113.8']);
  });

  it('draws as many requests of a busy moment as of a calm one of the same size', async () => {
    const { file, requests } = world();
    const start = Math.floor(now / hour) * hour - 3 * hour;
    const insert = file.query(`INSERT INTO request (at, network, address, host, method, path, status,
      bytes, ms, agent, source, odd, code, cause)
      VALUES (?, '203.0.113.7', '203.0.113.7', 'example.test', 'GET', '/', 200, 1, 5, '', '', 0, '', 'fine')`);
    file.transaction(() => Array.from({ length: 4000 }, (_, index) => (
      insert.run(index < 2000 ? start + 1000 + (index % 50) : start + hour + index * 900))))();
    const points = await requests.points(start, start + 3 * hour);
    const busy = points.filter(({ at }) => at < start + hour).length;
    expect(points.length).toBeGreaterThanOrEqual(900);
    expect(busy).toBeGreaterThan(400);
    expect(points.length - busy).toBeGreaterThan(400);
  });

  it('reads the first part of a period again, when its requests got a country later', async () => {
    const { file, take } = world();
    const start = Math.floor(now / hour) * hour - 5 * hour;
    await take([{ at: start + 40 * 60_000, path: '/late' }]);
    file.exec('UPDATE request SET country = NULL');
    let clock = now;
    const hours = new RequestHours(file, () => clock);
    const country = async () => {
      const [part] = await hours.read(start + 30 * 60_000, start + hour);
      return part?.groups[0]?.country;
    };
    expect(await country()).toBe('');
    file.exec("UPDATE request SET country = 'BR'");
    expect(await country()).toBe('');
    clock += 11 * 60_000;
    expect(await country()).toBe('BR');
  });

  it('counts each origin once over all the hours, and leaves room for other work between them', async () => {
    const { requests, take } = world();
    const old = Array.from({ length: 30 }, (_, index) => ({ at: now - index * hour, path: `/${index}` }));
    await take(old.reverse());
    let turns = 0;
    let working = true;
    const other = () => { turns += 1; if (working) setImmediate(other); };
    setImmediate(other);
    const [view, flows, points] = await Promise.all([
      requests.traffic(now - 2 * day, now + 1),
      requests.flows(now - 2 * day, now + 1),
      requests.points(now - 2 * day, now + 1),
    ]);
    working = false;
    const total = (rows: readonly { count: number }[]) => (
      rows.reduce((sum, { count: each }) => sum + each, 0));
    expect(turns).toBeGreaterThan(5);
    expect(total(view.causes)).toBe(30);
    expect(total(flows)).toBe(30);
    expect(points).toHaveLength(30);
    expect(view.kinds.reduce((sum, { origins }) => sum + origins, 0)).toBeLessThanOrEqual(1);
    // A request of now appears in the next answer, and the former hours stay as they were.
    await take([{ path: '/new' }]);
    expect(total((await requests.traffic(now - 2 * day, now + 2)).causes)).toBe(31);
  });
});

describe('the questions of a period (040/FR-032)', () => {
  it('accepts only the known forms', () => {
    const happened = {
      kind: 'happened', group: 'guard', from: 1, to: 2, before: null,
    };
    expect(askOf({ ...happened, extra: 1 })).toEqual(happened as ReturnType<typeof askOf>);
    expect(askOf({ ...happened, group: 'everything' })).toBeNull();
    expect(askOf({ ...happened, to: 1 })).toBeNull();
    expect(askOf({ ...happened, to: 93 * day })).toBeNull();
    expect(askOf({
      kind: 'origin-list', mode: 'closed', from: 5, before: null,
    })).toEqual({
      kind: 'origin-list', mode: 'closed', from: 5, before: null,
    });
    expect(askOf({
      kind: 'origin-list', mode: 'closed', from: 'yesterday', before: null,
    })).toBeNull();
    expect(askOf({ kind: 'traffic', from: 1, to: 2 })).toEqual({ kind: 'traffic', from: 1, to: 2 });
  });
});

describe('the period of the header (040/AC-032.2)', () => {
  it('is only where the screen follows it', () => {
    expect(followsPeriod('acessos', 'resumo')).toBe(true);
    expect(followsPeriod('geral', '')).toBe(true);
    expect([['firewall', 'bloqueados'], ['deploy', 'agora'], ['nginx', 'limites'], ['acessos', 'origens']] as const)
      .toSatisfy((places) => places.every(([screen, tab]) => !followsPeriod(screen, tab)));
  });

  it('wins over the period that a link fixed, and keeps the other filters', () => {
    const hash = '#acessos?aba=pedidos&causa=failed&tempo=15&em=3';
    expect(hasOwnPeriod(hash)).toBe(true);
    expect(withoutOwnPeriod(hash)).toBe('#acessos?aba=pedidos&causa=failed');
    expect(hasOwnPeriod('#logs?em=3')).toBe(false);
  });

  it('knows its own place, whatever the order, and the start of a commit', () => {
    expect(isHere('#firewall?aba=bloqueados&prazo=logo', '#firewall?prazo=logo&aba=bloqueados')).toBe(true);
    expect(isHere('#firewall?aba=bloqueados', '#firewall?aba=suspeitos')).toBe(false);
    expect(sameCommit('abcdef12', 'abcdef1234567890')).toBe(true);
    expect(sameCommit('', 'abcdef12')).toBe(false);
    expect([stepOf(60), stepOf(129_600)]).toEqual([60_000, 600_000]);
  });
});

describe('the filters that a link carries (040/FR-032)', () => {
  const client = path.join(import.meta.dir, '../../../infra/server/panel/client');
  const files = (place: string): string[] => readdirSync(place).filter((name) => name !== 'node_modules')
    .map((name) => path.join(place, name))
    .flatMap((each) => (statSync(each).isDirectory() ? files(each) : [each]))
    .filter((each) => /\.tsx?$/u.test(each));
  const places: Readonly<Record<string, string>> = {
    acessos: 'access/', logs: 'logs.tsx', servidor: 'server/', firewall: 'firewall.tsx', postgresql: 'postgres/', nginx: 'nginx/', deploy: 'deploy/', carga: 'load/', problemas: 'problems.tsx', email: 'mail.tsx',
  };

  it('are named by every list that has a search or a choice (AC-033.1)', () => {
    const silent = files(path.join(client, 'screens')).filter((name) => {
      const text = readFileSync(name, 'utf8');
      return /<SearchField|<FacetMenu/u.test(text) && !/applied=\{/u.test(text);
    });
    expect(silent.map((name) => path.relative(client, name))).toEqual([]);
  });

  it('are all read by the screen that it opens', () => {
    const texts = files(client).map((name) => [name, readFileSync(name, 'utf8')] as const);
    const lost = texts.flatMap(([name, text]) => [...text.matchAll(/hrefOf\('(\w+)', \{([^}]*)\}/gu)].flatMap(([, screen, given]) => {
      const own = texts.filter(([each]) => each.includes(`screens/${places[screen!]}`)).map(([, each]) => each).join('\n');
      return [...given!.matchAll(/(\w+):/gu)].map(([, key]) => key!)
        // The evidence has its own closed list, and its own test.
        .filter((key) => !['aba', 'evidencia', 'servico'].includes(key) && !own.includes(`'${key}'`))
        .map((key) => `${path.relative(client, name)}: ${screen} does not read ${key}`);
    }));
    expect(lost).toEqual([]);
  });
});
