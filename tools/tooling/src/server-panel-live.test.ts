import { Database } from 'bun:sqlite';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import {
  appendFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { askOf } from '../../../infra/server/panel/asks.ts';
import DataTool from '../../../infra/server/panel/data-tool.ts';
import Faults, { recordOf, type ErrorRecord } from '../../../infra/server/panel/faults.ts';
import Guard, { closedHours, isNetwork, readBanned } from '../../../infra/server/panel/guard.ts';
import History, { openKept } from '../../../infra/server/panel/history.ts';
import Logs from '../../../infra/server/panel/logs.ts';
import { networkOf } from '../../../infra/server/panel/guard-address.ts';
import { readAsked, type Asked } from '../../../infra/server/panel/origins.ts';
import Outside from '../../../infra/server/panel/outside.ts';
import { explainOf, planOf } from '../../../infra/server/panel/plans.ts';
import { mailSettings, sendMail } from '../../../infra/server/panel/mail.ts';
import { problemsOf, type Problem } from '../../../infra/server/panel/problems.ts';
import Requests from '../../../infra/server/panel/requests.ts';
import { publicText, safeText } from '../../../infra/server/panel/safe-text.ts';
import { cacheOf, readUnits } from '../../../infra/server/panel/services.ts';
import SiteNotice, { type Words } from '../../../infra/server/panel/site-notice.ts';
import TailFile from '../../../infra/server/panel/tail-file.ts';
import Tickets, { type Tracker } from '../../../infra/server/panel/tickets.ts';
import Topics from '../../../infra/server/panel/topics.ts';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const start = Date.parse('2026-12-27T12:00:00Z');
const memory = () => new Database(':memory:', { strict: true });
const directories: string[] = [];
const place = () => {
  const made = mkdtempSync(path.join(tmpdir(), 'panel-'));
  directories.push(made);
  return made;
};
afterEach(() => directories.splice(0).forEach((each) => rmSync(each, { recursive: true })));

describe('kept history (040/FR-002, FR-004)', () => {
  it('writes one value for each minute, and rolls the old ones into hours', () => {
    const history = new History(memory());
    history.keep(start, { cpu: 10, memory: null });
    history.keep(start + 30_000, { cpu: 30 });
    history.keep(start + minute, { cpu: 50 });
    history.flush();
    expect(history.read(['cpu', 'none'], start, start + hour).lines).toEqual({
      cpu: [
        [start, 20, 30],
        [start + minute, 50, 50],
      ],
      none: [],
    });
    history.keep(start + 3 * day, { cpu: 1 });
    history.keep(start + 3 * day + minute, { cpu: 1 });
    expect(history.read(['cpu'], start, start + hour).lines.cpu).toEqual([]);
    expect(history.read(['cpu'], start - day, start + 3 * day).lines.cpu![0]).toEqual([
      start,
      35,
      50,
    ]);
  });

  it('opens ninety days in less than a second (AC-002.1)', () => {
    const file = memory();
    const history = new History(file);
    file.transaction(() => Array.from({ length: 90 * 24 }, (_, index) => file.query('INSERT INTO hour VALUES (?, ?, 1, 2)').run('cpu', start - index * hour)))();
    const before = performance.now();
    const { lines } = history.read(['cpu'], start - 90 * day, start);
    expect(performance.now() - before).toBeLessThan(1000);
    expect(lines.cpu!.length).toBeLessThanOrEqual(361);
  });

  it('counts the uptime from the installation, with the stop of a service and of the server (AC-004.1)', () => {
    const history = new History(memory());
    const look = (from: number, to: number, up: boolean, booted = 0) => {
      for (let at = from; at <= to; at += minute) {
        history.state('api', up, at, booted);
      }
    };
    expect(history.uptime('api', start)).toBeNull();
    look(start - 100 * minute, start - 10 * minute, true);
    look(start - 9 * minute, start - 4 * minute, false);
    look(start - 3 * minute, start, true);
    const view = history.uptime('api', start)!;
    expect(view.up).toBe(true);
    expect(view.percent['1']!).toBeCloseTo(94, 0);
    expect(view.percent['90']).toBe(view.percent['1']);
    expect(view.lastFailure!.to - view.lastFailure!.from).toBeCloseTo(6 * minute, -4);
    expect(view.from).toBeCloseTo(start - 4 * minute, -5);
    expect(view.days).toHaveLength(90);
    expect(view.days.filter(({ percent }) => percent !== null)).toHaveLength(1);
    // The panel was silent and the server did not restart: nobody knows. A restart is a stop.
    look(start + hour, start + hour, true, start - day);
    expect(history.uptime('api', start + hour)!.lastFailure).toEqual(view.lastFailure);
    look(start + 2 * hour, start + 2 * hour, true, start + 2 * hour - minute);
    expect(history.uptime('api', start + 2 * hour)!.lastFailure!.from).toBe(start + hour + 1);
  });

  it('keeps a damaged file aside, and begins another', () => {
    const file = path.join(place(), 'panel.db');
    writeFileSync(
      file,
      'this is not a database, and it is long enough to be read as one'.repeat(40),
    );
    new History(openKept(file, 7)).mark(start, 'release', 'abc');
    expect(readdirSync(path.dirname(file)).some((name) => name.includes('damaged-7'))).toBe(true);
    expect(new History(openKept(file, 8)).marks(0, start)).toEqual([
      { at: start, kind: 'release', text: 'abc' },
    ]);
  });

  it('reads a topic at its own pace, and gives it only when it changed (FR-001)', async () => {
    let reads = 0;
    let value: unknown = 'a';
    const topics = new Topics({
      host: {
        everyMs: 10,
        quietMs: null,
        read: async () => {
          reads += 1;
          return value;
        },
      },
      broken: {
        everyMs: 10,
        quietMs: 10,
        read: async () => {
          throw new Error('no answer');
        },
      },
    });
    await Promise.all(topics.tick(0));
    expect(reads).toBe(0);
    expect(topics.changed(['host', 'other'], {}, 0)).toEqual({});
    await Promise.all(topics.tick(20));
    expect(topics.changed(['host'], {}, 20)).toEqual({ host: { version: 1, value: 'a' } });
    await Promise.all(topics.tick(40));
    expect([reads, topics.changed(['host'], { host: 1 }, 40)]).toEqual([2, {}]);
    value = 'b';
    topics.hurry('host');
    await Promise.all(topics.tick(41));
    expect(topics.changed(['host', 'broken'], { host: 1 }, 41)).toEqual({
      host: { version: 2, value: 'b' },
    });
  });

  it('tells the memory of a program from the files that Linux keeps for it (AC-005.2)', () => {
    const stat = 'anon 300\nfile 90\nkernel 5\nshmem 20\nfile_mapped 7\n';
    expect(cacheOf(stat)).toBe(70);
    expect([cacheOf(''), cacheOf('file 9'), cacheOf('file 1\nshmem 2')]).toEqual([null, null, 0]);
    const text = 'Id=xnurse-site.service\nActiveState=active\nMemoryCurrent=400\nControlGroup=/system.slice/xnurse-site.service';
    const look = (stats: Map<string, string>) => readUnits(text, start, null, stats).views.find(({ key }) => key === 'site');
    expect(look(new Map([['/system.slice/xnurse-site.service', stat]]))).toMatchObject({ memoryBytes: 330, cacheBytes: 70 });
    // Without the parts, the whole is shown and nothing is made up.
    expect(look(new Map())).toMatchObject({ memoryBytes: 400, cacheBytes: null });
  });

  it('035/AC-016.5 takes the state of the site from its socket, and its use from its program', () => {
    const site = (socket: string, program: string, restarts = 0) => readUnits(
      `Id=xnurse-site.socket\nActiveState=${socket}\nActiveEnterTimestamp=@100\n\nId=xnurse-site.service\nActiveState=${program}\nNRestarts=${restarts}\nMainPID=7`,
      start,
      null,
    ).views.find(({ key }) => key === 'site');
    expect(site('active', 'inactive')).toMatchObject({
      state: 'active', program: 'inactive', since: 100_000, pid: 7,
    });
    expect(site('active', 'active')).toMatchObject({ program: 'active' });
    expect(site('active', 'activating')).toMatchObject({ state: 'active' });
    expect(site('active', 'activating', 3)).toMatchObject({ state: 'activating', restarts: 3 });
    expect(site('active', 'failed')).toMatchObject({ state: 'failed' });
    expect(site('inactive', 'inactive')).toMatchObject({ state: 'inactive' });
  });

  it('reads every unit of one answer of systemctl', () => {
    const block = (spent: string) => `Id=nginx.service\nActiveState=active\nActiveEnterTimestamp=@100\nNRestarts=2\nMainPID=7\nMemoryCurrent=[not set]\nCPUUsageNSec=${spent}`;
    const first = readUnits(block('0'), start, null);
    const { views } = readUnits(
      `${block('500000000')}\n\nId=other.service\nActiveState=failed`,
      start + 1000,
      first.now,
    );
    expect(views.find(({ key }) => key === 'nginx')).toMatchObject({
      state: 'active',
      since: 100_000,
      restarts: 2,
      pid: 7,
      memoryBytes: null,
      cpuPercent: 50,
    });
    expect(views.find(({ key }) => key === 'api')).toMatchObject({
      state: 'unknown',
      cpuPercent: null,
    });
  });
});

describe('origin of the requests, and the firewall (040/FR-009 to FR-011)', () => {
  const now = Date.now();
  const asked = (change: Partial<Asked> = {}): Asked => ({
    at: now,
    address: '203.0.113.7',
    host: 'x-coach.app',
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
  const world = (names: string[] = []) => {
    const closed: [string, number][] = [];
    const requests = new Requests(memory(), {
      hosts: ['x-coach.app'],
      country: async () => 'BR',
      names: async () => names,
      close: async (network, seconds) => {
        closed.push([network, seconds]);
        return true;
      },
      closedHours,
      own: ['198.51.100.1'],
    });
    let offset = 0;
    const take = (...list: Partial<Asked>[]) => {
      offset += 1;
      return requests.take(list.map(asked), { name: 'requests', inode: 1, offset });
    };
    return { requests, closed, take };
  };
  const everything = {
    host: null,
    cause: null,
    origin: null,
    network: null,
    text: '',
    from: 0,
    before: null,
  } as const;

  it('closes who looks for secrets, for longer each time (AC-010.1, AC-011.1)', async () => {
    const { requests, closed, take } = world();
    await take({ path: '/.env', status: 404 });
    expect(closed).toEqual([]);
    await take({ path: '/wp-login.php', status: 404 });
    expect(closed).toEqual([['203.0.113.7', 3600]]);
    const origin = requests.origin('203.0.113.7')!;
    expect(origin.kind).toBe('attack');
    expect(origin.reasons.join()).toContain('/.env');
    expect(origin.reasons.join()).toContain('/wp-login.php');
    expect(await requests.shut('203.0.113.7')).toBe('closed');
    expect(closed[1]).toEqual(['203.0.113.7', 24 * 3600]);
    expect(requests.closed(now).map(({ network }) => network)).toEqual(['203.0.113.7']);
    requests.reopen('203.0.113.7');
    expect(requests.closed(now)).toEqual([]);
    expect(requests.origin('203.0.113.7')!.kind).toBe('person');
  });

  it('leaves alone a gym, a verified search robot, the owner, and the server (AC-010.2, AC-011.2)', async () => {
    const gym = world();
    await gym.take(...Array.from({ length: 400 }, (_, index) => ({ path: `/peptideos/${index}` })));
    await gym.take(
      ...Array.from({ length: 20 }, () => ({ path: '/old', status: 404, from: 'x-coach.app' })),
    );
    expect(gym.closed).toEqual([]);
    const probe = [
      { path: '/.env', status: 404 },
      { path: '/.git/config', status: 404 },
    ];
    const robot = (names: string[]) => {
      const made = world(names);
      return made
        .take(...probe.map((each) => ({ ...each, agent: 'Googlebot/2.1' })))
        .then(() => made.closed);
    };
    expect(await robot(['crawl-1.googlebot.com'])).toEqual([]);
    expect(await robot(['crawl-1.googlebot.com.example.test'])).toHaveLength(1);
    const owner = world();
    owner.requests.own(['203.0.113.7']);
    await owner.take(...probe);
    expect(owner.closed).toEqual([]);
    expect(await owner.requests.shut('203.0.113.7', 24)).toBe('safe');
    expect(await owner.requests.shut('198.51.100.1', 24)).toBe('safe');
  });

  it('finds the requests behind a count, by cause (AC-009.1)', async () => {
    const { requests, take } = world();
    await take(
      { path: '/a' },
      { path: '/old', status: 404, from: 'x-coach.app' },
      { path: '/old', status: 404, from: 'x-coach.app' },
      { path: '/old', status: 404, from: 'x-coach.app' },
      { path: '/slow', status: 499 },
      { path: '/v1/me', status: 500, code: 'abcdef12' },
      { path: '/v1/other', status: 401, address: '2001:db8:1:2:3::4' },
    );
    const errors = requests.find({ ...everything, cause: 'errors' });
    expect(errors.total).toBe(6);
    expect(Object.fromEntries(errors.causes.map(({ cause, count }) => [cause, count]))).toEqual({
      fine: 1,
      'broken-link': 3,
      'gave-up': 1,
      failed: 1,
      refused: 1,
    });
    expect(
      requests.find({ ...everything, text: 'abcdef12' }).rows.map(({ path: found }) => found),
    ).toEqual(['/v1/me']);
    expect(requests.find({ ...everything, text: '%' }).total).toBe(0);
    expect(requests.find({ ...everything, network: '2001:db8:1:2::/64' }).total).toBe(1);
    expect(requests.faults('broken-link', 0)).toMatchObject([
      { path: '/old', count: 3, from: 'x-coach.app' },
    ]);
    await requests.settle(now);
    const view = requests.view(now, [{ network: '192.0.2.9', until: null, by: 'sshd' }], true);
    expect(view.countries).toEqual([{ country: 'BR', requests: 7 }]);
    expect(view.closed).toEqual([
      {
        network: '192.0.2.9',
        until: null,
        by: 'sshd',
        country: null,
      },
    ]);
    requests.prune(now + 181 * day);
    expect(requests.find(everything).total).toBe(0);
  });

  it('reads the line of nginx, and judges an IPv6 visitor by its network', () => {
    const line = '{"at":"1766836800.123","address":"203.0.113.7","host":"x-coach.app","method":"GET","path":"/a","status":"200","bytes":"12","seconds":"0.250","service":"0.100, 0.200","agent":"Mozilla \\"x\\"","from":"","odd":"0","code":"<bad>"}';
    expect(readAsked(line)).toMatchObject({
      at: 1766836800123,
      status: 200,
      ms: 250,
      serviceMs: 100,
      code: '',
      odd: false,
    });
    expect([readAsked('{'), readAsked('null'), readAsked('{"at":"x"}')]).toEqual([
      null,
      null,
      null,
    ]);
    expect(networkOf('2001:DB8::1')).toBe('2001:db8:0:0::/64');
    expect(networkOf('::ffff:192.0.2.1')).toBe('192.0.2.1');
    const conf = readFileSync(
      new URL('../../../infra/server/files/nginx/xnurse-limits.conf', import.meta.url),
      'utf8',
    );
    // Every field that the panel reads is written, and none holds a query or a whole former
    // address.
    const format = /log_format xnurse_origin([\s\S]*?);\n/u.exec(conf)![1]!;
    [
      'at',
      'address',
      'host',
      'method',
      'path',
      'status',
      'bytes',
      'seconds',
      'service',
      'agent',
      'from',
      'odd',
      'code',
    ].forEach((name) => expect(format).toContain(`"${name}":"$`));
    expect(format).not.toMatch(
      /\$(?:args|query_string|request_uri|request\b|http_referer|http_cookie|http_authorization)/u,
    );
  });

  it('puts only an address in a rule of the firewall, and closes again after a restart', async () => {
    expect(['1.2.3.4', '2001:db8::/64'].every(isNetwork)).toBe(true);
    expect(
      ['1.2.3.4/8', '2001:db8::1', '1.2.3.4 }; flush ruleset', '', 5, 'x/64/64'].some(isNetwork),
    ).toBe(false);
    const ran: string[] = [];
    const guard = new Guard(async (command) => {
      ran.push(command.slice(1).join(' '));
      if (command.includes('ruleset')) {
        return {
          code: 0,
          text: JSON.stringify({
            nftables: [{
              set: {
                family: 'inet',
                table: 'f2b-table',
                name: 'addr-set-sshd',
                type: 'ipv4_addr',
                elem: ['192.0.2.1'],
              },
            }],
          }),
        };
      }
      return {
        code: command.includes('list') ? 1 : 0,
        text: "[{'sshd': ['192.0.2.1']}, {'xnurse-panel': []}]",
      };
    });
    expect(
      await guard.prepare(
        [
          { network: '1.2.3.4', until: 11_000, by: 'painel' },
          { network: '5.6.7.8', until: 500, by: 'painel' },
        ],
        1000,
      ),
    ).toBe(true);
    expect(ran).toEqual([
      'list table inet xnurse_guard',
      '-f /usr/local/lib/xnurse/guard.nft',
      'delete element inet xnurse_guard closed4 { 1.2.3.4 }',
      'add element inet xnurse_guard closed4 { 1.2.3.4 timeout 10s }',
    ]);
    expect(await guard.close('1.2.3.4; reboot', 5)).toBe(false);
    expect(await guard.banned()).toEqual([{ network: '192.0.2.1', until: null, by: 'sshd' }]);
    expect(readBanned('ERROR')).toEqual([]);
  });

  it('follows a file across a rotation, and goes on from where it stopped', async () => {
    const file = path.join(place(), 'log');
    const tail = new TailFile(file);
    expect(await tail.lines()).toEqual([]);
    writeFileSync(file, 'one\ntwo\nhal');
    expect(await tail.lines()).toEqual(['one', 'two']);
    appendFileSync(file, 'f\n');
    const again = new TailFile(file, 1000, tail.place);
    expect(await again.lines()).toEqual(['half']);
    renameSync(file, `${file}.1`);
    writeFileSync(file, 'new\n');
    expect(await again.lines()).toEqual(['new']);
  });
});

describe('problems that become issues (040/FR-012, FR-013)', () => {
  const problem = (key: string): Problem => ({
    key,
    text: 'texto',
    fix: 'conserto',
    screen: 'geral',
    issue: {
      title: `Title ${key}`,
      evidence: ['seen from 203.0.113.7'],
      where: 'here',
      check: 'so',
    },
  });
  const world = () => {
    const calls: string[] = [];
    const states: Record<string, string> = {};
    const linear = { away: false };
    const issues = new Map<string, string>();
    const tracker: Tracker = {
      open: async ({ id, title, description }) => {
        if (linear.away) {
          throw new Error('no answer');
        }
        expect(`${title}${description}`).not.toContain('203.0.113.7');
        issues.set(id, title);
        calls.push(`open ${title}`);
        return { id, identifier: `XNU-${issues.size}`, url: `https://linear.example/${id}` };
      },
      states: async (ids) => ids.map((id) => ({ id, type: states[issues.get(id)!] ?? 'unstarted', at: null })),
      comment: async (id, text) => {
        calls.push(`comment ${issues.get(id)} ${text.slice(0, 30)}`);
      },
      reopen: async (id) => {
        calls.push(`reopen ${issues.get(id)}`);
        states[issues.get(id)!] = 'unstarted';
      },
    };
    const begun: string[] = [];
    const tickets = new Tickets(memory(), tracker, async (key) => {
      begun.push(key);
    });
    return {
      tickets,
      calls,
      states,
      linear,
      begun,
      last: (from: number, minutes: number, ...keys: string[]) => {
        for (let at = from; at <= from + minutes * minute; at += 10_000) {
          tickets.see(keys.map(problem), at);
        }
        return from + minutes * minute;
      },
      stateOf: (key: string, at: number) => (
        tickets.view(at).find((each) => each.key === key)?.state),
    };
  };

  it('opens one issue after five minutes, waits for Linear, and never opens it twice (AC-012.1, AC-012.2)', async () => {
    const {
      tickets, calls, linear, last, stateOf,
    } = world();
    let now = last(start, 4, 'disk');
    await tickets.follow(now, null);
    expect([calls, stateOf('disk', now)]).toEqual([[], 'seen']);
    now = last(now, 2, 'disk');
    linear.away = true;
    await expect(tickets.follow(now, null)).rejects.toThrow('no answer');
    expect(stateOf('disk', now)).toBe('waiting');
    linear.away = false;
    now = last(now, 60, 'disk');
    await tickets.follow(now, null);
    await tickets.follow(now, null);
    expect(calls).toEqual(['open Title disk']);
    expect(tickets.view(now)[0]).toMatchObject({
      state: 'open',
      identifier: 'XNU-1',
      present: true,
    });
  });

  it('puts the eleventh problem of a day in one issue for the rest (AC-012.1)', async () => {
    const { tickets, calls, last } = world();
    const now = last(start, 6, ...Array.from({ length: 13 }, (_, index) => `p${index}`));
    await tickets.follow(now, null);
    expect(calls.filter((call) => call.startsWith('open'))).toHaveLength(11);
    expect(calls.filter((call) => call.startsWith('comment'))).toHaveLength(3);
  });

  it('measures again after the correction: solved, or open again (AC-013.1)', async () => {
    const {
      tickets, calls, states, begun, last, stateOf,
    } = world();
    let now = last(start, 6, 'query:1', 'disk');
    await tickets.follow(now, null);
    Object.assign(states, { 'Title query:1': 'completed', 'Title disk': 'started' });
    await tickets.follow(now, now + 1);
    expect([stateOf('query:1', now), stateOf('disk', now), begun]).toEqual([
      'checking',
      'started',
      ['query:1'],
    ]);
    states['Title disk'] = 'completed';
    await tickets.follow(now, now + 1);
    // Only the disk is still full when the ten minutes end.
    now = last(now, 11, 'disk');
    await tickets.follow(now, start + 7 * minute);
    expect([stateOf('query:1', now), stateOf('disk', now)]).toEqual(['solved', 'open']);
    expect(calls.filter((call) => call.startsWith('reopen'))).toEqual(['reopen Title disk']);
    // One that comes back later uses its former issue.
    now = last(now + hour, 6, 'query:1');
    await tickets.follow(now, null);
    expect(calls.at(-1)).toBe('reopen Title query:1');
    states['Title disk'] = 'canceled';
    await tickets.follow(now, null);
    expect(stateOf('disk', now)).toBe('muted');
  });

  it('joins equal errors, and a new one in a version is an incident (038/FR-004, FR-006)', () => {
    const faults = new Faults(memory());
    const line = (at: number, version: string) => `api-1 | ${JSON.stringify({
      v: 1,
      kind: 'error',
      at: new Date(at).toISOString(),
      request: 'abcdef12',
      route: 'GET /v1/foods',
      version,
      process: '1',
      name: 'StoreError',
      code: 'store.away',
      status: 503,
      place: 'store.ts:1',
      message: 'No answer',
      causes: [],
      origin: 'request',
    })}`;
    [
      [0, 'a'],
      [1000, 'a'],
      [hour, 'a'],
      [2 * hour, 'b'],
    ].forEach(([after, version]) => {
      faults.add(recordOf(line(start + Number(after), String(version))) as ErrorRecord);
    });
    // The same version, once, after a quiet hour: the incident that closed opens again.
    const again = new Faults(memory());
    [0, 10 * minute, 39 * minute, 70 * minute].forEach((after) => {
      again.add(recordOf(line(start + after, 'a')) as ErrorRecord);
    });
    expect(again.view(start + 39 * minute)[0]!.incidentAt).toBe(start + 70 * minute);
    expect(again.incidents(start + 70 * minute, () => 0)).toHaveLength(1);
    expect(again.incidents(start + 100 * minute, () => 0)).toEqual([]);
    const steady = new Faults(memory());
    [0, 10 * minute, 39 * minute].forEach((after) => {
      steady.add(recordOf(line(start + after, 'a')) as ErrorRecord);
    });
    expect(steady.view(start + 39 * minute)[0]!.incidentAt).toBe(start);
    const [view] = faults.view(start + 2 * hour);
    expect(view).toMatchObject({
      count: 4,
      firstVersion: 'a',
      lastVersion: 'b',
      incidentAt: start + 2 * hour,
      requests: expect.any(Array),
    });
    expect(faults.incidents(start + 2 * hour, () => 0)).toHaveLength(1);
    expect(faults.incidents(start + 3 * hour, () => 0)).toEqual([]);
    expect([recordOf('no'), recordOf('{"v":1,"at":"x"}'), recordOf('{"v":2')]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('reaches Linear and GitHub with their keys, and never says them (FR-014, NFR-004)', async () => {
    const asked: { address: string; key: string | null; body: string }[] = [];
    const answers: Response[] = [];
    let now = 0;
    const make = (keys: { linearKey: string; githubKey: string }) => new Outside({
      ...keys,
      now: () => now,
      fetch: async (address, request) => {
        asked.push({
          address,
          key: new Headers(request.headers).get('authorization'),
          body: String(request.body ?? ''),
        });
        return answers.shift()!;
      },
    });
    const outside = make({ linearKey: 'lin_api_1234567890', githubKey: '' });
    const data = (value: object) => Response.json({ data: value });
    answers.push(
      data({
        teams: {
          nodes: [
            {
              id: 't',
              states: { nodes: [{ id: 's', type: 'unstarted', name: 'Todo' }] },
              labels: { nodes: [] },
            },
          ],
        },
      }),
      data({ issueLabelCreate: { issueLabel: { id: 'l' } } }),
      data({ issues: { nodes: [] } }),
      data({ issueCreate: { issue: { id: 'i', identifier: 'XNU-1', url: 'u' } } }),
    );
    expect(await outside.answer('open', { id: 'i', title: 'T', description: 'D' })).toEqual({
      id: 'i',
      identifier: 'XNU-1',
      url: 'u',
    });
    expect(JSON.parse(asked[3]!.body).variables.input).toMatchObject({
      teamId: 't',
      stateId: 's',
      labelIds: ['l'],
    });
    answers.push(
      Response.json({
        workflow_runs: [
          {
            id: 5,
            name: 'CI',
            status: 'completed',
            conclusion: 'failure',
            run_started_at: '2026-12-27T00:00:00Z',
            updated_at: '2026-12-27T00:01:00Z',
          },
        ],
      }),
      Response.json({ workflows: [{ path: '.github/workflows/ci.yml' }] }),
    );
    const ci = (await outside.answer('ci', {})) as {
      runs: object[];
      stress: boolean;
      key: boolean;
    };
    expect(ci).toMatchObject({ runs: [{ id: '5', state: 'bad' }], stress: false, key: false });
    const before = asked.length;
    now += 1000;
    await outside.answer('ci', {});
    expect(asked).toHaveLength(before);
    expect(asked.at(-1)!.key).toBeNull();
    await expect(outside.answer('start', { visitors: 40, seconds: 30 })).rejects.toThrow(
      'Falta a chave',
    );
    await expect(
      make({ linearKey: '', githubKey: '' }).answer('states', { ids: ['i'] }),
    ).rejects.toThrow('no key');
    await expect(outside.answer('other', {})).rejects.toThrow();
  });
});

describe('the public site is down (040/FR-016)', () => {
  const world = () => {
    const sent: Words[] = [];
    const mail = { away: false };
    const file = memory();
    const notice = () => new SiteNotice(file, async (words) => {
      if (mail.away) {
        throw new Error('no answer');
      }
      sent.push(words);
    });
    return { sent, mail, notice };
  };

  it('writes one message after five minutes, and one when it is back (AC-016.2)', async () => {
    const { sent, notice } = world();
    await notice().see({ up: true, from: start - hour }, start - minute);
    await notice().see({ up: false, from: start }, start + 4 * minute);
    expect(sent).toEqual([]);
    await notice().see({ up: false, from: start }, start + 5 * minute);
    // The agent restarts in the middle, and remembers.
    await notice().see({ up: false, from: start }, start + 60 * minute);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('desde 27/12, 09:00');
    expect(sent[0]!.text).toContain('arquivos que o nginx envia');
    const again = { up: true, from: start + 76 * minute };
    await notice().see(again, start + 77 * minute);
    await notice().see(again, start + 78 * minute);
    expect(sent.map(({ subject }) => subject)).toEqual([
      'O site público está fora do ar', 'O site público voltou',
    ]);
    expect(sent[1]!.text).toContain('76 min');
  });

  it('says nothing of a short stop, and tells the next long one', async () => {
    const { sent, notice } = world();
    await notice().see({ up: false, from: start }, start + 2 * minute);
    await notice().see({ up: true, from: start + 3 * minute }, start + 4 * minute);
    expect(sent).toEqual([]);
    await notice().see({ up: false, from: start + hour }, start + hour + 6 * minute);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Veja o log dele');
    // It was back only between two readings: another stop, another message.
    await notice().see({ up: false, from: start + 2 * hour }, start + 2 * hour + 6 * minute);
    expect(sent).toHaveLength(2);
  });

  it('tries again what the mail program did not take (AC-016.3)', async () => {
    const { sent, mail, notice } = world();
    const site = { up: false, from: start };
    mail.away = true;
    await expect(notice().see(site, start + 6 * minute)).rejects.toThrow('no answer');
    mail.away = false;
    await notice().see(site, start + 7 * minute);
    await notice().see(site, start + 8 * minute);
    expect(sent).toHaveLength(1);
    mail.away = true;
    const back = { up: true, from: start + 9 * minute };
    await expect(notice().see(back, start + 9 * minute)).rejects.toThrow('no answer');
    mail.away = false;
    await notice().see(back, start + 10 * minute);
    expect(sent).toHaveLength(2);
  });

  it('tells a site that a command stopped from one that failed (AC-016.1)', () => {
    const problems = (state: string) => problemsOf(
      {
        at: start,
        release: {
          current: 'a'.repeat(40), newest: null, steps: [], history: [],
        },
        database: null,
        host: { disks: [] },
        backup: { at: start, bytes: 1 },
        nginx: { sites: [] },
        jobs: { failed: [] },
        pages: null,
      } as unknown as Parameters<typeof problemsOf>[0],
      {
        units: [{ key: 'site', unit: 'xnurse-site.service', state }] as unknown as Parameters<typeof problemsOf>[1]['units'],
        requests: { faults: () => [] } as unknown as Requests,
        since: () => 0,
        incidents: [],
        guarded: true,
      },
    );
    expect(problems('active')).toEqual([]);
    expect(problems('inactive').map(({ key, text }) => [key, text])).toEqual([['down:site', 'A geração das páginas está parada. O site continua no ar.']]);
    expect(problems('inactive')[0]!.issue.evidence[0]).toContain('A command stopped it');
    expect(problems('failed').map(({ key, text }) => [key, text])).toEqual([['down:site', 'O site está fora do ar.']]);
  });

  it('reads who writes and who receives, and says no address in an error', () => {
    expect(mailSettings('SMTP_PORT=2525\nMAIL_FROM="no-reply@example.test"\nSECURITY_MAIL_TO=owner@example.test\n'))
      .toEqual({ port: 2525, from: 'no-reply@example.test', to: 'owner@example.test' });
    expect(mailSettings("MAIL_FROM=a@example.test\nSECURITY_MAIL_TO='b@example.test'").port).toBe(25);
    ['', 'MAIL_FROM=a@example.test', 'MAIL_FROM=a@example.test\nSECURITY_MAIL_TO=b@example.test> x'].forEach((text) => {
      expect(() => mailSettings(text)).toThrow('MAIL_FROM or SECURITY_MAIL_TO is missing');
    });
  });

  const mailProgram = async (answer: (line: string) => string | null) => {
    const heard: string[] = [];
    let body = false;
    const server = createServer((socket) => {
      socket.write('220 lab\r\n');
      let rest = '';
      socket.on('error', () => {});
      socket.on('data', (part) => {
        const lines = `${rest}${part.toString()}`.split('\r\n');
        rest = lines.pop()!;
        lines.forEach((line) => {
          heard.push(line);
          if (body && line !== '.') {
            return;
          }
          body = line === 'DATA';
          const words = answer(line);
          if (words === null) {
            socket.destroy();
          } else {
            socket.write(words);
          }
        });
      });
    });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    return {
      heard,
      settings: {
        port: (server.address() as AddressInfo).port, from: 'no-reply@example.test', to: 'owner@example.test',
      },
      close: () => new Promise((resolve) => { server.close(resolve); }),
    };
  };
  const words = { subject: 'O site público voltou', text: 'Olá.\n\n. fim' };
  const usual = (line: string) => (
    (line.startsWith('EHLO') && '250-lab\r\n250 SIZE\r\n') || (line === 'DATA' && '354 go\r\n') || '250 ok\r\n');

  it('gives the message to the mail program of the server', async () => {
    const program = await mailProgram(usual);
    await sendMail(program.settings, words);
    expect(program.heard).toContain('RCPT TO:<owner@example.test>');
    const text = program.heard.slice(program.heard.indexOf('') + 1, program.heard.indexOf('.')).join('');
    expect(Buffer.from(text, 'base64').toString()).toBe(words.text);
    const subject = program.heard.find((line) => line.startsWith('Subject:'))!;
    expect(Buffer.from(subject.split('?')[3]!, 'base64').toString()).toBe(words.subject);
    await program.close();
  });

  it('fails when the program refuses, ends, or is not there', async () => {
    const refusing = await mailProgram((line) => (line.startsWith('RCPT') ? '550 owner@example.test unknown\r\n' : usual(line)));
    await expect(sendMail(refusing.settings, words)).rejects.toThrow('the mail program refused the owner: 550');
    await refusing.close();
    const ending = await mailProgram((line) => (line === 'DATA' ? null : usual(line)));
    await expect(sendMail(ending.settings, words)).rejects.toThrow('did not answer DATA');
    await ending.close();
    await expect(sendMail(ending.settings, words)).rejects.toThrow('did not answer the connection');
  });
});

describe('plans, logs, and the data tool (040/FR-006, FR-008, FR-015)', () => {
  const scan = {
    'Node Type': 'Seq Scan',
    'Relation Name': 'product_texts',
    'Total Cost': 900,
    'Plan Rows': 10,
    Filter: "((product_id = $1) AND (kind = 'x'::text))",
  };
  it('never asks for an index that exists (AC-006.1)', () => {
    const plan = (indexes: Parameters<typeof planOf>[1]) => planOf([{ Plan: scan }], indexes)!;
    const without = plan([
      {
        table: 'product_texts',
        name: 'other',
        columns: ['id'],
        rows: 5000,
      },
    ]);
    expect(without.fix).toContain('product_id ou kind');
    const ready = plan([
      {
        table: 'product_texts',
        name: 'by_product',
        columns: ['product_id'],
        rows: 5000,
      },
    ]);
    expect(ready.text).toContain('não usa o índice by_product');
    expect(ready.fix).not.toContain('Crie');
    expect(planOf([], [])).toBeNull();
    const repeated = planOf(
      [
        {
          Plan: {
            'Node Type': 'Index Scan',
            'Total Cost': 1000,
            'Plan Rows': 100,
            Plans: [
              {
                'Node Type': 'Index Scan',
                'Relation Name': 'texts',
                'Total Cost': 9,
                'Plan Rows': 1,
                'Parent Relationship': 'SubPlan',
                'Subplan Name': 'SubPlan 1',
              },
            ],
          },
        },
      ],
      [],
    )!;
    expect(repeated.text).toContain('Repete uma consulta em texts');
  });

  it('explains a statement without running it, and only one', () => {
    expect(explainOf('/* a */ SELECT 1 WHERE id = $1;')).toBe(
      'EXPLAIN (GENERIC_PLAN, FORMAT JSON) SELECT 1 WHERE id = $1',
    );
    expect(['SELECT 1; DROP TABLE a', 'VACUUM', ''].map(explainOf)).toEqual([null, null, null]);
  });

  it('hides secrets, people, and queries, and leaves the rest (AC-015.1, AC-005.1)', () => {
    const hidden = safeText(
      'postgres://ana:abc@db/x password=hunter2 "token":"abc123" Bearer abcdef123456 ana@example.test /reset?code=77 --api-key zzz lin_api_1234567890',
    );
    ['abc@', 'hunter2', 'abc123', 'abcdef123456', 'ana@example', '77', 'zzz', '1234567890'].forEach(
      (text) => expect(hidden).not.toContain(text),
    );
    const plain = 'xnurse-job@device-alerts.service: finished in 12 ms, commit 0123456789abcdef0123456789abcdef01234567';
    expect(safeText(plain)).toBe(plain);
    expect(publicText('from 203.0.113.7 and 2001:db8:1:2::/64 at 10:20:30')).toBe(
      'from [address] and [address] at 10:20:30',
    );
  });

  it('finds the lines of a log, and the ones around a time (FR-015)', async () => {
    const lines = Array.from(
      { length: 300 },
      (_, index) => `${new Date(start + index * 1000).toISOString().replace('T', ' ').replace('Z', ' UTC')} [7] ${index % 100 === 0 ? 'ERROR' : 'LOG'}:  line ${index} password=abc`,
    );
    const logs = new Logs(async () => ({ code: 0, text: lines.join('\n') }));
    const ask = {
      source: 'database',
      find: '',
      level: 'all',
      before: null,
      around: null,
    } as const;
    const last = await logs.read(ask);
    expect(last.lines.at(-1)!.text).toContain('line 299');
    expect(last.more).toBe(true);
    expect(JSON.stringify(last)).not.toContain('abc');
    const former = await logs.read({ ...ask, before: last.lines[0]!.id });
    expect(former.lines.at(-1)!.at!).toBeLessThan(last.lines[0]!.at!);
    expect((await logs.read({ ...ask, level: 'error' })).lines).toHaveLength(3);
    expect(
      (await logs.read({ ...ask, around: start + 150_000 })).lines.some(({ text }) => text.includes('line 150 ')),
    ).toBe(true);
  });

  it('takes only known questions, with only their own fields', () => {
    expect(askOf({ kind: 'process', pid: 7, more: 1 })).toEqual({ kind: 'process', pid: 7 });
    [
      { kind: 'process', pid: '7' },
      { kind: 'plan', id: '1; DROP' },
      { kind: 'trace', code: '../../x' },
      { kind: 'origin', network: '1.2.3.4/8' },
      { kind: 'ci-run', id: '1/jobs' },
      null,
      {
        kind: 'history',
        keys: ['cpu'],
        from: 0,
        to: 200 * day,
      },
      {
        kind: 'history',
        keys: ["a'"],
        from: 0,
        to: 1,
      },
      {
        kind: 'log',
        source: '/etc/passwd',
        find: '',
        level: 'all',
        before: null,
        around: null,
      },
      {
        kind: 'requests',
        ...{
          host: null,
          cause: 'x',
          origin: null,
          network: null,
          text: '',
          from: 0,
          before: null,
        },
      },
    ].forEach((ask) => expect(askOf(ask)).toBeNull());
  });

  it('keeps pg-view behind the session, and its cookies on the server (AC-008.2)', async () => {
    const sent: { target: string; cookie: string; method: string }[] = [];
    let open = true;
    const tool = new DataTool({
      open: () => open,
      origin: 'https://painel.x-coach.app',
      ask: async (target, request) => {
        sent.push({
          target,
          cookie: new Headers(request.headers).get('cookie')!,
          method: String(request.method),
        });
        return new Response('<html><head><script src="/dados/_nuxt/a.js"></script></head></html>', {
          headers: { 'content-type': 'text/html', 'set-cookie': 'session=kept; HttpOnly' },
        });
      },
    });
    const base = await tool.begin('token');
    const get = (address: string, init: RequestInit = {}) => tool.fetch(new Request(`https://painel.x-coach.app${address}`, init));
    // The first page of pg-view asks for a database: the frame begins after it.
    const first = await get(base);
    expect([first.status, first.headers.get('location')]).toEqual([302, `${base}dashboard`]);
    const page = await get(`${base}dashboard`);
    expect(page.headers.get('set-cookie')).toBeNull();
    expect(page.headers.get('content-security-policy')).toStartWith(
      'sandbox allow-scripts allow-forms allow-downloads;',
    );
    expect(await page.text()).toContain(`src="${base}_nuxt/a.js"`);
    expect(sent.at(-1)).toMatchObject({
      target: '/dados/dashboard',
      cookie: expect.stringContaining('session=kept'),
    });
    expect((await get(`${base}api/query`, { method: 'POST', body: 'x'.repeat(60_001) })).status).toBe(413);
    expect((await get('/dados/')).status).toBe(404);
    const second = await tool.begin('token');
    expect((await get(base)).status).toBe(404);
    expect((await get(`${second}dashboard`)).status).toBe(200);
    open = false;
    expect((await get(second)).status).toBe(404);
  });
});

describe('the packages of the page', () => {
  it('are the ones that the types and the tests of the repository use', () => {
    const read = (file: string) => JSON.parse(readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const { dependencies } = read('infra/server/panel/client/package.json');
    expect(read('package.json').devDependencies).toMatchObject(dependencies);
  });
});
