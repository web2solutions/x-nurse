import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  readdir, readFile, readlink, stat, statfs,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import { loadavg, networkInterfaces } from 'node:os';
import path from 'node:path';
import {
  administer,
  commands,
  isAction,
  isOwn,
  type ActionName,
  type OwnAction,
} from './actions.ts';
import {
  askOf, isSource, type Ask, type Told,
} from './asks.ts';
import Webmail from './webmail.ts';
import MailAdmin, { queueOf } from './mail-admin.ts';
import {
  closedOf, refusalsOf, summaryOf, spanDays, statsOf, type MailStats, type MailSummary,
} from './mail-stats.ts';
import { greets, listenerOf, processesOf } from './mail-receiver.ts';
import type { Receiver } from './mail-receiver.ts';
import {
  databaseView, prepareReader, readBackups, query, type Reading,
} from './database.ts';
import ActionJournal from './action-journal.ts';
import Cpus from './cpus.ts';
import {
  jobsCommand, readJobs, readTimers, timersCommand,
} from './job-timers.ts';
import LinuxCpuSource from './cpu-source.ts';
import DeviceNotice from './device-notice.ts';
import ErrorJournal from './error-journal.ts';
import Faults, { recordOf, type LogRecord } from './faults.ts';
import Guard, {
  closedHours, isNetwork, isOpenTarget, type Closed,
} from './guard.ts';
import History, { keptDays, openKept } from './history.ts';
import IncidentNotice from './incident-notice.ts';
import type { Live, ProblemsView, TopicName } from './live.ts';
import Load, { follow, readKeys } from './load.ts';
import Logs, { LogCursor } from './logs.ts';
import {
  diskUse,
  memoryUse,
  networkUse,
  processView,
  type HostView,
  type ProcessView,
  type PartialSnapshot,
} from './metrics.ts';
import Nginx from './nginx.ts';
import Passing, { windowMinutes, type PassingView } from './passing.ts';
import NginxChange from './nginx-change.ts';
import { siteNames } from './nginx-settings.ts';
import { sizeOf } from './load-sizes.ts';
import { networkOf } from './guard-address.ts';
import { readAsked } from './origins.ts';
import {
  explainOf, indexesQuery, planOf, type IndexRule,
} from './plans.ts';
import { observeProblems } from './problems.ts';
import { mailSettings, sendMail } from './mail.ts';
import Processes from './processes.ts';
import QueryEvidence from './query-evidence.ts';
import { safeText } from './safe-text.ts';
import ReleaseEvidence from './release-evidence.ts';
import { queriesView, statements, type QueriesReading } from './queries.ts';
import {
  readLines, readStages, readSteps, type ReleaseEvent, type ReleaseView,
} from './release.ts';
import Requests from './requests.ts';
import RequestReplay from './request-replay.ts';
import LogExport from './log-export.ts';
import {
  readUnits, unitsCommand, type ServiceKey, type UnitView,
} from './services.ts';
import SiteNotice from './site-notice.ts';
import { cacheView, pagesView } from './site.ts';
import redisInfo from './redis-info.ts';
import TailFile from './tail-file.ts';
import Tickets, { type Issue, type IssueState } from './tickets.ts';
import Topics, { type TopicRule } from './topics.ts';
import type { DatabaseView, DiskUseView, JobsView } from './views.ts';

// The programs that PM2 keeps up. The site has none (035/FR-016).
const services = ['api'] as const;
const root = '/opt/xnurse';
const state = '/var/lib/xnurse';
const answerMs = 3000;
const listenMs = 5000;
/**
 * One statement that only reads, as the administrator. Unlike `runuser`, it writes no session in
 * the journal.
 */
const reader = [
  '/usr/bin/setpriv',
  '--reuid=postgres',
  '--regid=postgres',
  '--init-groups',
  '/usr/bin/env',
  'PGOPTIONS=-c statement_timeout=2000 -c default_transaction_read_only=on',
  'PGCONNECT_TIMEOUT=3',
  'PGAPPNAME=xnurse-panel',
  // The one in /usr/bin is a program in Perl that looks for this one, and costs far more.
  '/usr/lib/postgresql/16/bin/psql',
  '--no-psqlrc',
  '-qtAX',
];
const shownEvents = 20;
const mostNetworks = 100;
const snapshotNames = [
  'host', 'processes', 'services', 'release', 'database', 'backup', 'backups',
  'nginx', 'load', 'cache', 'pages', 'jobs', 'mailWaiting', 'mail',
] as const;

/** `done` names what changed when only a part of many did. */
type Reply = { ok: boolean; message: string; done?: string[] };
export type AgentPorts = {
  load: Load;
  requests: Requests;
  tickets: Tickets;
  faults: Faults;
  history: History;
  journal: ActionJournal;
  cpus: Cpus;
  guard: Guard;
  notice: SiteNotice;
  logs: Logs;
  /** The program that reaches Linear and GitHub. */
  outside: (name: string, body: object) => Promise<unknown>;
  bootedAt: number;
};
type Rpc = {
  call(method: string, input: object, done: (error: unknown, list: unknown) => void): void;
};
type Socket = {
  connect(file: string): void;
  close(): void;
  on(event: string, listener: () => void): void;
};

/** Runs a program and gives its exit code, the end of what it wrote, and its last line. */
function run(
  command: readonly string[],
  longest = 2000,
  input?: string,
): Promise<{ code: number; text: string; last: string }> {
  return new Promise((resolve) => {
    const child = spawn(command[0]!, command.slice(1), { stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdin.on('error', () => { /* An early command exit is reported by its exit status. */ });
    child.stdin.end(input);
    let text = '';
    const keep = (part: Buffer) => {
      text = `${text}${part.toString()}`.slice(-longest);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', () => resolve({ code: 127, text: '', last: 'the command did not start' }));
    child.on('close', (code) => resolve({
      code: code ?? 1,
      text,
      last: text.trim().split('\n').at(-1)?.slice(0, 300) ?? '',
    }));
  });
}

/**
 * 035/FR-017, 040: the side of the panel with rights over the server. It answers only on a local
 * socket of the panel, reads measures in topics, keeps their history, and runs the fixed actions
 * of `actions.ts`.
 */
export default class Agent {
  #busy = false;

  readonly #ports: AgentPorts;

  readonly #webmail = new Webmail();

  async #mailStats(): Promise<MailStats> {
    // The list files what is spam first, so the numbers are the ones of the folders.
    await this.#webmail.list();
    const [{ boxes, seen }, log, rules] = await Promise.all([
      this.#webmail.seen(),
      run(['/usr/bin/journalctl', '-u', 'postfix@-', '--since', `${spanDays} days ago`, '-o', 'short-unix', '--no-pager', '-q'], 2_000_000),
      // What the panel closed is in its own table of the firewall.
      run(['/usr/sbin/nft', 'list', 'table', 'inet', 'xnurse_guard'], 200_000),
    ]);
    const closed = new Set([
      ...this.#banned.map(({ network }) => network), ...closedOf(rules.text),
    ]);
    return statsOf(seen, refusalsOf(log.text), closed, boxes, Date.now());
  }

  async #mailSummary(): Promise<MailSummary> {
    const [{ boxes, seen }, log, queue] = await Promise.all([
      this.#webmail.seen(),
      run(['/usr/bin/journalctl', '-u', 'postfix@-', '--since', '24 hours ago', '-o', 'short-unix', '--no-pager', '-q'], 2_000_000),
      run(['/usr/sbin/postqueue', '-j'], 200_000),
    ]);
    // Without the server's mail directory there is nothing to tell.
    if (boxes.length === 0) throw new Error('A recepção de e-mail não está configurada.');
    const summary = summaryOf(
      seen,
      refusalsOf(log.text),
      queueOf(queue.text),
      boxes.length,
      Date.now(),
    );
    const last = Math.max(0, ...seen.filter(({ folder }) => folder !== 'sent').map(({ at }) => at));
    return { ...summary, receiver: await this.#receiver(last || null) };
  }

  /** When the program last greeted: it is not asked again for 5 minutes, to keep its log clean. */
  #greetedAt = 0;

  async #receiver(last: number | null): Promise<Receiver> {
    const [port, open, table] = await Promise.all([
      run(['/usr/bin/ss', '-Hltnp', 'sport = :25']),
      run(['/usr/bin/ss', '-Hnt', 'state', 'established', 'sport = :25']),
      run(['/usr/bin/ps', '-eo', 'pid=,ppid=,comm=,rss=,etimes='], 200_000),
    ]);
    const { listening, open: reachable, pid } = listenerOf(port.text);
    let answers = listening && Date.now() - this.#greetedAt < 5 * 60_000;
    if (listening && !answers) {
      answers = await greets();
      this.#greetedAt = answers ? Date.now() : 0;
    }
    return {
      listening,
      open: reachable,
      answers,
      connections: open.text.split('\n').filter((line) => line.trim()).length,
      processes: processesOf(table.text, pid),
      last,
    };
  }

  // The list of the queue is longer than what a command usually keeps.
  #mailAdmin(): MailAdmin {
    return new MailAdmin(this.#webmail, (command) => run(command, 200_000));
  }

  readonly #nginx = new Nginx();

  #passing = new Passing();

  /** The log was read up to now, so the drawing of the visits counts each new line. */
  #caughtUp = false;

  #cacheBefore: { at: number; lookups: number } | null = null;

  readonly #processes: Processes;

  readonly topics: Topics<TopicName>;

  #unitsBefore: Parameters<typeof readUnits>[2] = null;

  #networkBefore: { at: number; received: number; sent: number } | null = null;

  #database: Reading | null = null;

  #banned: Closed[] = [];

  #guarded = true;

  #enforcementHealthy = false;

  #enforcementAt: number | null = null;

  #requestHealthy = false;

  #diskUse: DiskUseView | null = null;

  #tracker: ProblemsView['tracker'] = 'away';

  constructor(ports: AgentPorts) {
    this.#ports = ports;
    this.#countPassing();
    this.#processes = new Processes(ports.bootedAt);
    const seconds = 1000;
    const rule = (
      everyMs: number,
      quietMs: number | null,
      read: () => Promise<unknown>,
      validity: Pick<TopicRule, 'available' | 'dependsOn'> = {},
    ) => ({
      everyMs,
      quietMs,
      read,
      ...validity,
    });
    const measured = { available: (value: unknown) => value !== null };
    this.topics = new Topics<TopicName>({
      host: rule(2 * seconds, 15 * seconds, () => this.#host()),
      processes: rule(5 * seconds, 30 * seconds, () => Agent.#everyInstance()),
      table: rule(3 * seconds, null, () => this.#processes.list()),
      units: rule(5 * seconds, 15 * seconds, () => this.#units()),
      services: rule(2 * seconds, 5 * seconds, async () => Object.fromEntries((this.#live('units') ?? []).map(({ key, state: word }) => [key, word])), { dependsOn: ['units'] }),
      database: rule(10 * seconds, 60 * seconds, () => this.#readDatabase(), measured),
      backups: rule(15 * seconds, 60 * seconds, () => readBackups(`${state}/backups`)),
      backup: rule(5 * seconds, 15 * seconds, async () => this.#live('backups')?.[0] ?? null, { dependsOn: ['backups'] }),
      nginx: rule(2 * seconds, 15 * seconds, () => this.#readNginx()),
      load: rule(1 * seconds, 10 * seconds, async () => ports.load.view()),
      cache: rule(5 * seconds, 30 * seconds, () => this.#readCache(), measured),
      pages: rule(3 * seconds, 30 * seconds, () => readFile(`${root}/current/pages/.state.json`, 'utf8').then(pagesView, () => null), measured),
      jobs: rule(15 * seconds, 60 * seconds, () => Agent.#jobs()),
      mailWaiting: rule(15 * seconds, 60 * seconds, () => Agent.#mailWaiting()),
      mail: rule(30 * seconds, 120 * seconds, () => this.#mailSummary()),
      release: rule(3 * seconds, 30 * seconds, () => this.#readRelease()),
      uptime: rule(10 * seconds, 15 * seconds, () => this.#readUptime(), { dependsOn: ['units'] }),
      marks: rule(30 * seconds, null, async () => {
        const now = Date.now();
        return ports.history.marks(now - keptDays * 86_400_000, now);
      }),
      events: rule(5 * seconds, null, async () => ports.journal.events(this.#live('backups') ?? [])),
      origins: rule(5 * seconds, null, async () => {
        if (!this.#requestHealthy) throw new Error('A leitura dos pedidos está interrompida. O histórico retido continua disponível.');
        if (!this.#enforcementHealthy) throw new Error('As regras do firewall estão sem leitura válida. O histórico retido continua disponível.');
        return ports.requests.view(Date.now(), this.#banned, this.#guarded);
      }),
      faults: rule(5 * seconds, null, async () => ports.faults.view(Date.now())),
      problems: rule(5 * seconds, 10 * seconds, () => this.#readProblems()),
      ci: rule(10 * seconds, null, () => ports.outside('ci', {})),
    });
  }

  #live<Name extends TopicName>(name: Name): Live[Name] | undefined {
    return this.topics.value(name) as Live[Name] | undefined;
  }

  /** The words of the services, and what each uses. */
  async #units(): Promise<UnitView[]> {
    const { code, text } = await run(unitsCommand, 40_000);
    if (code !== 0) throw new Error('The service measurements are unavailable.');
    const groups = [...text.matchAll(/^ControlGroup=(\/[\w./@\\-]+)$/gmu)].map(([, group]) => group!);
    const stats = new Map(await Promise.all(groups.map(async (group) => (
      [group, await readFile(`/sys/fs/cgroup${group}/memory.stat`, 'utf8').catch(() => '')] as const))));
    const { views, now } = readUnits(text, Date.now(), this.#unitsBefore, stats);
    this.#unitsBefore = now;
    const firewall = views.find(({ key }) => key === 'firewall')!;
    firewall.state = await this.#ports.guard.standing() ? 'active' : 'inactive';
    this.#ports.history.keep(
      now.at,
      Object.fromEntries(
        views.flatMap((view) => [
          [`unit.${view.key}.cpu`, view.cpuPercent],
          [`unit.${view.key}.own`, view.memoryBytes],
          [`unit.${view.key}.files`, view.cacheBytes],
        ]),
      ),
    );
    return views;
  }

  async #readNginx() {
    const view = {
      ...await this.#nginx.view(),
      passing: this.passed(),
    };
    this.#ports.history.keep(Date.now(), {
      'nginx.connections': view.status?.active,
      'nginx.rate': view.requestsPerSecond,
    });
    return view;
  }

  async #readCache() {
    const read = cacheView(await redisInfo('/run/redis/redis-server.sock'));
    const now = Date.now();
    const before = this.#cacheBefore;
    this.#cacheBefore = read && { at: now, lookups: read.lookups };
    const view = read && {
      ...read,
      lookupsPerSecond: before && read.lookups >= before.lookups && now > before.at
        ? (read.lookups - before.lookups) / ((now - before.at) / 1000) : null,
    };
    this.#ports.history.keep(now, {
      'cache.memory': view?.usedBytes,
      'cache.hits': view?.hitPercent,
    });
    return view;
  }

  async #readRelease(): Promise<ReleaseView> {
    const view = await Agent.#release();
    view.history
      .filter(({ code }) => code === 0)
      .forEach(({ at, kind, commit }) => this.#ports.history.mark(at, kind, commit.slice(0, 8)));
    return view;
  }

  /** Whether each app and service answers, and not only whether its program runs (040/FR-004). */
  async #readUptime(): Promise<Live['uptime']> {
    const { history, bootedAt } = this.#ports;
    const now = Date.now();
    const units = this.#live('units');
    if (!units) {
      return {};
    }
    const active = (key: ServiceKey) => units.find((unit) => unit.key === key)?.state === 'active';
    const signal = AbortSignal.timeout(answerMs);
    const answers = (address: string) => fetch(address, { signal }).then(
      ({ status }) => status < 500,
      () => false,
    );
    const installed = this.#live('release')?.current != null;
    // The pages are files that nginx sends, so this one is of the version in use. Port 3100 is
    // never
    // asked: that would start the program that makes them (035/FR-016).
    const sent = (address: string) => fetch(address, { signal }).then(({ ok }) => ok, () => false);
    const [api, site, web] = await Promise.all([
      installed && active('api') ? answers('http://127.0.0.1:8788/v1/health') : false,
      installed && active('nginx') ? sent('http://127.0.0.1:8081/robots.txt') : false,
      active('nginx') ? answers('http://127.0.0.1:8081/nginx-status') : false,
    ]);
    const states: Record<string, boolean> = {
      ...(installed
        ? {
          api: api && web,
          site,
          app: web,
          office: web,
        }
        : {}),
      panel: active('panel') && web,
      server: true,
      nginx: web,
      database: active('database') && this.#live('database') !== null,
      cache: active('cache') && this.#live('cache') !== null,
      mail: active('mail'),
      guard: active('guard') && active('firewall'),
      data: active('data'),
    };
    return Object.fromEntries(
      Object.entries(states).map(([key, up]) => {
        const before = this.#live('uptime')?.[key];
        history.state(key, up, now, bootedAt);
        if (before?.up && !up) {
          history.mark(now, 'incident', key);
        }
        return [key, history.uptime(key, now)];
      }),
    );
  }

  /** Available values remain readable when an unrelated measurement source fails. */
  snapshot(): PartialSnapshot {
    const values = snapshotNames.map((name) => [name, this.#live(name)] as const)
      .filter(([, value]) => value !== undefined);
    return { at: Date.now(), ...Object.fromEntries(values) } as PartialSnapshot;
  }

  async #readProblems(): Promise<ProblemsView> {
    const { tickets, requests, faults } = this.#ports;
    const now = Date.now();
    const sources = this.topics.sources([...snapshotNames, 'units'], {});
    const values = snapshotNames.filter((name) => sources[name]?.state === 'current')
      .map((name) => [name, this.#live(name)] as const);
    const current = { at: now, ...Object.fromEntries(values) } as PartialSnapshot;
    tickets.observe(observeProblems(current, {
      units: sources.units?.state === 'current' ? this.#live('units') : undefined,
      requests: this.#requestHealthy ? requests : undefined,
      since: tickets.since,
      incidents: faults.incidents(now, tickets.since),
      guarded: this.#guarded,
    }));
    return { tickets: tickets.view(now), tracker: this.#tracker };
  }

  /** Sends to Linear what waits, and asks for the state of the open issues. */
  async follow(): Promise<void> {
    try {
      await this.#ports.tickets.follow(Date.now(), this.#live('release')?.since ?? null);
      this.#tracker = 'good';
    } catch (error) {
      const words = error instanceof Error ? error.message : '';
      this.#tracker = words.includes('no key') ? 'no-key' : 'away';
      if (this.#tracker === 'away') {
        process.stderr.write(`tickets: ${words}\n`);
      }
    }
    this.topics.hurry('problems');
  }

  /** Starts the count of one statement again, so that its new measure has nothing of the former. */
  static async recount(key: string): Promise<void> {
    const id = /^query:(-?\d{1,20})$/u.exec(key)?.[1];
    if (id) {
      await run(administer(`SELECT pg_stat_statements_reset(0, 0, ${id})`));
    }
  }

  /** 040/FR-016: the owner is told that visitors do not reach the site, and that they do again. */
  async warn(): Promise<void> {
    // Both, because whether the site answers is read only while the units are.
    const sources = this.topics.sources(['uptime', 'units'], {});
    if (sources.uptime?.state !== 'current' || sources.units?.state !== 'current') return;
    const site = this.#live('uptime')?.site;
    if (site) {
      await this.#ports.notice.see(site, Date.now());
    }
  }

  async protect(): Promise<void> {
    const { guard, requests } = this.#ports;
    const now = Date.now();
    try {
      this.#guarded = await guard.prepare(requests.closed(now), now);
      await this.#readEnforcement();
    } catch (error) {
      this.#enforcementHealthy = false;
      this.#guarded = false;
      this.topics.hurry('origins', 'problems');
      throw error;
    } finally {
      await requests.settle(now);
    }
  }

  /** A failed read never replaces previously observed rules with a fabricated empty list. */
  async #readEnforcement(): Promise<boolean> {
    try {
      const banned = await this.#ports.guard.banned();
      this.#banned = banned;
      this.#enforcementAt = Date.now();
      this.#enforcementHealthy = true;
      return true;
    } catch (error) {
      this.#enforcementHealthy = false;
      process.stderr.write(`firewall read: ${safeText(error instanceof Error ? error.message : 'failed')}\n`);
      return false;
    } finally {
      this.topics.hurry('origins', 'problems');
    }
  }

  /**
   * Older requests were recovered, so the next reading of the log counts from what is kept. The
   * count waits for it: a reading that is saving its requests would add them a second time.
   */
  recount(): void {
    this.#caughtUp = false;
  }

  /** Counts the last minutes again, from the requests that are kept (040/FR-025). */
  #countPassing(): void {
    const now = Date.now();
    this.#passing = new Passing();
    this.#passing.take(this.#ports.requests.passed(now - windowMinutes * 60_000), now);
  }

  /** The visits of the last minutes, or null while the log is not read up to now. */
  passed(): PassingView | null {
    return this.#requestHealthy ? this.#passing.view(Date.now()) : null;
  }

  /** The new requests of the visitors, from the log of nginx. */
  async listen(tail: TailFile, name: string): Promise<void> {
    const { requests, history } = this.#ports;
    try {
      const saved = tail.place;
      const asked = (await tail.lines()).flatMap((line) => readAsked(line) ?? []);
      if (!tail.available) throw new Error('A fonte de pedidos não está disponível.');
      if (tail.place.inode !== saved.inode || tail.place.offset !== saved.offset) {
        try {
          await requests.take(asked, { name, ...tail.place }, tail.historical);
        } catch (error) {
          tail.retry(saved);
          const committed = requests.place(name);
          if (committed) tail.retry(committed);
          throw error;
        }
      }
      if (tail.historical) {
        this.#requestHealthy = false;
        this.#caughtUp = false;
        return;
      }
      this.#requestHealthy = true;
      const now = Date.now();
      // What arrived while the agent was away is in the file only, each request once.
      if (this.#caughtUp) this.#passing.take(asked, now);
      else this.#countPassing();
      this.#caughtUp = true;
      const recent = asked.filter(({ at }) => now - at < 60_000);
      const late = (list: typeof recent) => {
        const times = list.map(({ ms }) => ms).sort((one, other) => one - other);
        return times[Math.max(0, Math.ceil(times.length * 0.95) - 1)] ?? null;
      };
      const share = (count: number) => (count * 60_000) / listenMs;
      const of = (host: string) => recent.filter((each) => each.host === host);
      history.keep(now, {
        'asked.all': share(recent.length),
        'asked.errors': share(recent.filter(({ status }) => status >= 400).length),
        'asked.p95': late(recent.filter(({ status }) => status !== 101)),
        'asked.failed': share(recent.filter(({ status }) => status >= 500).length),
        ...Object.fromEntries(
          (['site', 'api'] as const).flatMap((key) => {
            const own = of(siteNames[key]).filter(({ status }) => status !== 101);
            return [
              [`${key}.rate`, share(own.length)],
              [`${key}.p95`, late(own)],
              [
                `${key}.ms`,
                own.length === 0 ? null : own.reduce((sum, { ms }) => sum + ms, 0) / own.length,
              ],
            ];
          }),
        ),
      });
    } catch (error) {
      this.#requestHealthy = false;
      throw error;
    }
  }

  /**
   * Answers one question of a page. The panel already checked its form, and it is checked again.
   */
  async tell(ask: Ask): Promise<Told> {
    const {
      history, requests, logs, outside,
    } = this.#ports;
    const found = (value: unknown, words: string): Told => (
      value === null ? { ok: false, message: words } : { ok: true, value });
    switch (ask.kind) {
      case 'mail-list':
        return { ok: true, value: await this.#webmail.list() };
      case 'mail-read':
        return found(await this.#webmail.open(ask.id), 'Esta mensagem não existe mais.');
      case 'mail-stats':
        return { ok: true, value: await this.#mailStats() };
      case 'mail-server':
        return { ok: true, value: await this.#mailAdmin().read() };
      case 'mail-file':
        return found(await this.#webmail.file(ask.id, ask.at), 'Este anexo não existe mais.');
      case 'history':
        history.flush();
        return { ok: true, value: history.read(ask.keys, ask.from, ask.to) };
      case 'sparks':
        history.flush();
        return { ok: true, value: history.sparks(ask.keys, ask.from, ask.to) };
      case 'disk-use':
        return { ok: true, value: await this.#readDiskUse() };
      case 'log-shape':
        return { ok: true, value: await logs.shape(ask.source, ask.from, ask.to) };
      case 'pipeline':
        return Agent.#abroad(outside('pipeline', { commit: ask.commit }));
      case 'commits':
        return Agent.#abroad(outside('commits', { from: ask.from, to: ask.to }));
      case 'job-log':
        return Agent.#abroad(outside('log', { id: ask.id }));
      case 'process': {
        const detail = await this.#processes.detail(ask.pid);
        if (ask.startedAt !== undefined) {
          const rows = await this.#processes.list();
          const same = rows.find((row) => row.pid === ask.pid);
          if (!same || same.startedAt !== ask.startedAt) {
            return { ok: false, message: 'Este processo terminou ou seu identificador foi reutilizado.' };
          }
        }
        return found(detail, 'Este processo já terminou.');
      }
      case 'plan':
        return Agent.#plan(ask.id);
      case 'nginx-files':
        return { ok: true, value: await Nginx.files() };
      case 'origin': {
        const row = requests.origin(ask.network, this.#banned);
        if (!row && !this.#enforcementHealthy) {
          return { ok: false, message: 'Não foi possível consultar as regras atuais desta origem. A fonte está sem leitura válida.' };
        }
        return found(row ? {
          ...row,
          enforcementStatus: {
            state: this.#enforcementHealthy ? 'current' : 'unavailable', at: this.#enforcementAt,
          },
        } : null, 'Nenhuma evidência retida desta origem.');
      }
      case 'request':
        return found(requests.request(ask.id), 'Esta requisição não está mais no período retido.');
      case 'origin-events':
        return { ok: true, value: requests.events(ask.network, ask.before) };
      case 'origin-list':
        if (ask.mode === 'closed' && ask.from === undefined && !this.#enforcementHealthy) {
          return { ok: false, message: 'As regras atuais estão sem leitura válida. A lista anterior foi preservada; tente novamente quando a fonte voltar.' };
        }
        return {
          ok: true,
          value: ask.from === undefined
            ? requests.listOrigins(ask.mode, ask.before, this.#banned)
            : requests.listOriginsSince(ask.mode, ask.from, ask.before, this.#banned),
        };
      case 'happened':
        return { ok: true, value: this.#ports.journal.happened(ask, this.#live('backups') ?? []) };
      case 'traffic':
        return { ok: true, value: await requests.traffic(ask.from, ask.to) };
      case 'flows':
        return { ok: true, value: await requests.flows(ask.from, ask.to) };
      case 'points':
        return { ok: true, value: await requests.points(ask.from, ask.to) };
      case 'origins':
        return {
          ok: true,
          value: requests.allOrigins(ask.origin, ask.text, ask.before, this.#banned),
        };
      case 'ticket-history':
        return { ok: true, value: this.#ports.tickets.history(ask.from, ask.to, ask.before) };
      case 'query': {
        const evidence = new QueryEvidence((sql, id) => run([
          ...reader, '-d', 'postgres', '--set', `query_id=${id}`, '--file=-',
        ], 200_000, sql));
        return found(await evidence.find(ask.id), 'As estatísticas desta consulta expiraram.');
      }
      case 'load-run':
        return found(await this.#ports.load.find(ask.at), 'Esta execução de carga não está mais disponível.');
      case 'release-run':
        return found(await new ReleaseEvidence(run).find(ask.commit, ask.at), 'Esta execução não está mais disponível.');
      case 'requests':
        return { ok: true, value: requests.find(ask) };
      case 'log':
        return { ok: true, value: await logs.read(ask) };
      case 'trace':
        return found(
          await Agent.#trace(ask.code),
          'Nenhum registro com este código nos últimos 30 dias.',
        );
      case 'ci-run':
        return Agent.#abroad(outside('run', { id: ask.id }));
      default: {
        const { code } = await run(administer(prepareReader, 'xnurse'));
        return code === 0
          ? { ok: true, value: true }
          : { ok: false, message: 'O banco não respondeu.' };
      }
    }
  }

  /** An answer of GitHub, or its reason for none. */
  static #abroad(asked: Promise<unknown>): Promise<Told> {
    return asked.then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({
        ok: false as const,
        message: error instanceof Error ? error.message : 'O GitHub não respondeu.',
      }),
    );
  }

  /** Reading the size of every directory costs disk, so one answer serves for an hour. */
  async #readDiskUse(): Promise<DiskUseView> {
    if (this.#diskUse && Date.now() - this.#diskUse.at < 3_600_000) return this.#diskUse;
    const places = {
      database: '/var/lib/postgresql', backups: `${state}/backups`, releases: `${root}/releases`, logs: '/var/log', panel: '/var/lib/xnurse-panel-agent',
    };
    const parts = await Promise.all(Object.entries(places).map(async ([key, place]) => {
      const { text } = await run(['/usr/bin/nice', '-n', '19', '/usr/bin/du', '-sxB1', place]);
      return { key, bytes: Number(/^(\d+)\s/mu.exec(text)?.[1] ?? 0) };
    }));
    this.#diskUse = { at: Date.now(), parts };
    return this.#diskUse;
  }

  /** 040/FR-006: the plan of a statement that was counted. `EXPLAIN` runs nothing. */
  static async #plan(id: string): Promise<Told> {
    const [text, indexes] = await Promise.all([
      run(
        administer(`SELECT query FROM pg_stat_statements WHERE queryid = ${id} LIMIT 1`),
        100_000,
      ),
      run([...reader, '-d', 'xnurse', '-c', indexesQuery], 500_000),
    ]);
    const explain = explainOf(text.text);
    const made = explain && (await run([...reader, '-d', 'xnurse', '-c', explain], 2_000_000));
    if (!made || made.code !== 0) {
      return { ok: false, message: 'O PostgreSQL não consegue mostrar o plano desta consulta.' };
    }
    const [known] = readLines<{ indexes: IndexRule[] }>(indexes.text);
    const plan = planOf(JSON.parse(made.text), known?.indexes ?? []);
    return plan ? { ok: true, value: plan } : { ok: false, message: 'O plano veio vazio.' };
  }

  /** Every line of one request, by its code (038/FR-015). */
  static async #trace(code: string): Promise<LogRecord[] | null> {
    const { text } = await run(
      [
        '/usr/bin/journalctl',
        '--quiet',
        '--no-pager',
        '--unit=xnurse-api.service',
        '--output=cat',
        '--since=-30d',
        '--lines=200',
        `--grep=${code}`,
      ],
      1_000_000,
    );
    const records = text
      .split('\n')
      .flatMap((line) => recordOf(line) ?? [])
      .filter(({ request }) => request === code);
    return records.length === 0 ? null : records;
  }

  async #own(name: OwnAction, settings: unknown): Promise<Reply> {
    const {
      load, requests, guard, outside,
    } = this.#ports;
    const {
      network, networks, hours, reason,
    } = Object(settings) as Readonly<Record<'network' | 'networks' | 'hours' | 'reason', unknown>>;
    if (name === 'mail-reply') {
      const {
        id, text, all, html, files,
      } = Object(settings) as Readonly<Record<'id' | 'text' | 'all' | 'html' | 'files', unknown>>;
      return this.#webmail.reply(id, text, all, { html, files });
    }
    if (name === 'mail-admin') return this.#mailAdmin().act(settings);
    if (name === 'mail-send') return this.#webmail.send(settings);
    if (name === 'mail-change') {
      const { ids, what } = Object(settings) as Readonly<Record<'ids' | 'what', unknown>>;
      return this.#webmail.change(ids, what);
    }
    if (name === 'load-start') {
      const { status, message } = load.begin(settings);
      return { ok: status === 202, message: status === 202 ? '' : message };
    }
    if (name === 'ci-start') {
      const size = sizeOf(settings);
      if (size === null) {
        return { ok: false, message: 'O tamanho não é um dos que existem.' };
      }
      return outside('start', size).then(
        () => ({ ok: true, message: '' }),
        (error: unknown) => ({
          ok: false,
          message: error instanceof Error ? error.message : 'O GitHub não respondeu.',
        }),
      );
    }
    if (networks !== undefined) {
      return this.#each(name, networks, hours, reason);
    }
    if (!isOpenTarget(network) || (name !== 'origin-open' && !isNetwork(network))) {
      return { ok: false, message: 'O endereço não é válido.' };
    }
    if (name === 'origin-open') {
      if (!await guard.open(network)) {
        requests.recordReopenFailure(network);
        await this.#readEnforcement();
        return { ok: false, message: 'Não foi possível confirmar a abertura. O endereço pode continuar fechado por uma regra ou grupo; atualize e consulte os detalhes antes de tentar de novo.' };
      }
      requests.reopen(network);
      // The mutation was verified already; refresh failure marks only its read source unavailable.
      await this.#readEnforcement();
      return { ok: true, message: '' };
    }
    if (![1, 24, 168, 720].includes(Number(hours))) {
      return { ok: false, message: 'O tempo não é um dos que existem.' };
    }
    const result = await requests.shut(network, Number(hours), typeof reason === 'string' ? reason : '');
    return {
      ok: result === 'closed',
      message:
        (result === 'safe'
          && 'Este endereço é seu, do servidor ou de um buscador verificado. Ele não pode ser fechado.')
        || (result === 'failed' && 'O firewall não aceitou o endereço.')
        || '',
    };
  }

  /** The same action over many addresses, one at a time. The answer names the ones that failed. */
  async #each(name: OwnAction, networks: unknown, hours: unknown, reason: unknown): Promise<Reply> {
    if (!Array.isArray(networks) || networks.length === 0 || networks.length > mostNetworks) {
      return { ok: false, message: `Escolha de 1 a ${mostNetworks} endereços.` };
    }
    const refused: string[] = [];
    const done: string[] = [];
    // eslint-disable-next-line no-restricted-syntax
    for (const network of new Set<unknown>(networks)) {
      // eslint-disable-next-line no-await-in-loop
      const reply = await this.#own(name, { network, hours, reason });
      if (reply.ok) done.push(String(network));
      else refused.push(`${String(network).slice(0, 60)}: ${reply.message}`);
    }
    if (refused.length === 0) return { ok: true, message: '' };
    const words = refused.slice(0, 5).join(' ');
    return done.length === 0 ? { ok: false, message: words }
      : { ok: false, message: `Feito em ${done.length} de ${done.length + refused.length}. ${words}`, done };
  }

  /** Runs one action and keeps what was asked, by whom, and how it ended (040/FR-027). */
  async act(name: ActionName, settings?: unknown, by: string | null = null): Promise<Reply> {
    const at = Date.now();
    const reply = await this.#act(name, settings).catch((error: unknown) => {
      process.stderr.write(`action ${name}: ${safeText(error instanceof Error ? error.message : 'failed')}\n`);
      return { ok: false, message: 'A ação falhou no servidor. Consulte o log do painel.' };
    });
    // 048/NFR-002: the record keeps that a reply left, and nothing of it.
    // Reading and filing mail is no event of the server.
    if (name !== 'mail-change') {
      // Of the mail, only what was done to the server is kept, and never an address or a text.
      const { what } = Object(settings) as { what?: unknown };
      let kept = settings;
      if (name.startsWith('mail-')) kept = name === 'mail-admin' ? { what } : null;
      this.#ports.journal.record(name, kept, reply, by, at);
    }
    this.topics.hurry('events');
    return reply;
  }

  async #act(name: ActionName, settings?: unknown): Promise<Reply> {
    if (isOwn(name)) {
      const reply = await this.#own(name, settings);
      this.topics.hurry('origins', 'load', 'ci');
      return reply;
    }
    const change = name === 'nginx-settings' ? NginxChange.read(settings) : null;
    const problem = change && !change.ok ? change.message : null;
    if (problem) {
      return { ok: false, message: problem };
    }
    const extra = name === 'nginx-settings' ? [JSON.stringify(settings)] : [];
    if (this.#busy) {
      return { ok: false, message: 'Outra ação está em curso.' };
    }
    this.#busy = true;
    try {
      let last = '';
      // eslint-disable-next-line no-restricted-syntax
      for (const command of commands[name]) {
        // A unit of its own: the action ends well also when the panel restarts in the middle.
        // eslint-disable-next-line no-await-in-loop
        const result = await run([
          '/usr/bin/systemd-run',
          '--quiet',
          '--wait',
          '--collect',
          '--pipe',
          '--unit=xnurse-panel-action',
          ...command,
          ...extra,
        ]);
        if (result.code !== 0) {
          const detail = /^Bun v[\d.]+/u.test(result.last) ? '' : safeText(result.last, 300);
          return {
            ok: false,
            message:
              result.code === 75
                ? 'Outro trabalho está em curso no servidor. Tente de novo em instantes.'
                : detail || `A ação terminou com o código ${result.code}. Consulte o log do serviço.`,
          };
        }
        last = result.last;
      }
      return { ok: true, message: last };
    } finally {
      this.#busy = false;
      this.topics.hurry(
        'units',
        'processes',
        'release',
        'database',
        'backups',
        'nginx',
        'cache',
        'uptime',
      );
    }
  }

  /**
   * The list of one PM2, by its own socket. The `connect` of PM2 is not used: it starts another PM2
   * when none listens, and the two then block each other.
   */
  static async #everyInstance(): Promise<ProcessView[]> {
    return (await Promise.all(services.map((name) => Agent.#instances(name)))).flat();
  }

  static async #instances(service: string): Promise<ProcessView[]> {
    const file = `/var/lib/xnurse-${service}/pm2/rpc.sock`;
    if (!existsSync(file)) {
      return [];
    }
    const modules = `${root}/pm2/current/node_modules/pm2/modules`;
    const load = createRequire(`${modules}/`);
    const socket = (load(`${modules}/pm2-axon`) as { socket(kind: string): Socket }).socket('req');
    const { Client } = load(`${modules}/pm2-axon-rpc`) as { Client: new (by: Socket) => Rpc };
    const list = await new Promise<unknown>((resolve) => {
      const timer = setTimeout(() => resolve([]), answerMs);
      const end = (value: unknown) => {
        clearTimeout(timer);
        resolve(value);
      };
      socket.on('error', () => end([]));
      socket.connect(file);
      new Client(socket).call('getMonitorData', {}, (error, found) => end(error ? [] : found));
    });
    socket.close();
    return Promise.all(
      (Array.isArray(list) ? list : []).map(async (entry) => {
        const view = processView(service, entry);
        const use = await readFile(`/proc/${view.pid}/io`, 'utf8').catch(() => '');
        return { ...view, ...diskUse(use) };
      }),
    );
  }

  async #host(): Promise<HostView> {
    const processes = this.#live('processes') ?? [];
    const disk = await statfs('/');
    const processBytes = processes.reduce((sum, { memoryBytes }) => sum + memoryBytes, 0);
    const used = { at: Date.now(), ...networkUse(await readFile('/proc/net/dev', 'utf8')) };
    const logical = await this.#ports.cpus.read(used.at);
    const before = this.#networkBefore;
    this.#networkBefore = used;
    const rate = (value: number, former: number) => (
      Math.max(0, value - former) / ((used.at - before!.at) / 1000));
    const view: HostView = {
      cpuPercent: logical.average,
      perCore: logical.cpus.filter(({ endedAt }) => endedAt === null)
        .map(({ percent }) => percent ?? 0),
      cpus: logical.cpus,
      load: loadavg(),
      memory: { ...memoryUse(await readFile('/proc/meminfo', 'utf8')), processBytes },
      disks: [
        {
          path: '/',
          totalBytes: disk.blocks * disk.bsize,
          usedBytes: (disk.blocks - disk.bfree) * disk.bsize,
        },
      ],
      network:
        before === null || used.at <= before.at
          ? null
          : {
            inPerSecond: rate(used.received, before.received),
            outPerSecond: rate(used.sent, before.sent),
          },
      bootedAt: this.#ports.bootedAt,
    };
    this.#ports.history.keep(used.at, {
      // The first reading has nothing before it, so it measures no time.
      cpu: before === null ? null : view.cpuPercent,
      memory: (view.memory.usedBytes / view.memory.totalBytes) * 100,
      disk: (view.disks[0]!.usedBytes / view.disks[0]!.totalBytes) * 100,
      load: view.load[0],
      'net.in': view.network?.inPerSecond,
      'net.out': view.network?.outPerSecond,
    });
    return view;
  }

  static async #release(): Promise<ReleaseView> {
    const named = async (link: string) => readlink(`${root}/${link}`).then(
      (target) => path.basename(target),
      () => null,
    );
    const [current, former] = await Promise.all([named('current'), named('former')]);
    // `xnurse-release` touches the directory of the version that it puts in use.
    const since = current === null
      ? null
      : await stat(`${root}/releases/${current}`).then(
        ({ mtimeMs }) => mtimeMs,
        () => null,
      );
    const text = (file: string) => readFile(file, 'utf8').catch(() => '');
    const [newest, running, history, steps] = await Promise.all([
      text(`${state}/update.json`),
      text('/run/xnurse-release.json'),
      text(`${state}/releases.jsonl`),
      run(
        [
          '/usr/bin/journalctl',
          '--quiet',
          '--no-pager',
          '--identifier=xnurse-release',
          '--lines=30',
          '--output=json',
          '--output-fields=MESSAGE',
        ],
        50_000,
      ),
    ]);
    const [now] = readLines<{ commit: string; at: number; pid: number; stages?: unknown }>(running);
    const stages = readStages(now?.stages);
    // The version on trial writes how many of its pages are ready.
    const made = now && stages.at(-1)?.key === 'trial' && /^[\w-]{1,64}$/u.test(now.commit)
      ? pagesView(await text(`${root}/releases/${now.commit}/pages/.state.json`)) : null;
    return {
      current,
      former,
      since,
      automatic: !existsSync(`${state}/update-off`),
      newest: readLines<NonNullable<ReleaseView['newest']>>(newest)[0] ?? null,
      // A release that was killed leaves its file, and no process.
      running: now && existsSync(`/proc/${now.pid}`) ? {
        commit: now.commit, at: now.at, stages, pages: made?.running ?? null,
      } : null,
      history: readLines<ReleaseEvent>(history).slice(-shownEvents).reverse()

        .map((event) => (event.stages === undefined ? event
          : { ...event, stages: readStages(event.stages) })),
      steps: readSteps(steps.text),
    };
  }

  /** By the local socket, as the administrator of the database. The connection only reads. */
  async #readDatabase(): Promise<DatabaseView | null> {
    const ask = async <Answer extends object>(name: string, sql: string) => {
      const { code, text } = await run([...reader, '-d', name, '-c', sql], 200_000);
      return code === 0 ? (readLines<Answer>(text)[0] ?? null) : null;
    };
    // The counts of the statements live outside the database of the product, and out of its copies.
    const [reading, counted] = await Promise.all([
      ask<Reading>('xnurse', query),
      ask<QueriesReading>('postgres', statements),
    ]);
    const view = reading && {
      ...databaseView(reading, this.#database),
      queries: counted && queriesView(counted),
    };
    this.#database = reading;
    this.#ports.history.keep(
      Date.now(),
      view === null
        ? {}
        : {
          'database.connections':
              view.connections.active + view.connections.idle + view.connections.held,
          'database.active': view.connections.active,
          'database.commits': view.commitsPerSecond,
          'database.cache': view.cachePercent,
          'database.size': view.sizeBytes,
        },
    );
    return view;
  }

  static async #jobs(): Promise<JobsView> {
    const { code, text } = await run(
      [
        '/usr/bin/systemctl',
        'list-units',
        '--all',
        '--plain',
        '--no-legend',
        '--no-pager',
        'xnurse-job@*',
        'xnurse-backup.*',
      ],
      20_000,
    );
    if (code !== 0) throw new Error('The job measurements are unavailable.');
    const timers = await run(timersCommand, 100_000);
    const known = timers.code === 0 ? readTimers(timers.text) : [];
    const told = known.length === 0
      ? null
      : await run(jobsCommand(known.map(({ activates }) => activates)), 100_000);
    const units = text
      .trim()
      .split('\n')
      .map((line) => line.replace(/^\W+/u, '').split(/\s+/u));
    return {
      active: units.filter(
        ([name = '', , active]) => name.endsWith('.timer') && active === 'active',
      ).length,
      failed: units
        .filter(([, , active]) => active === 'failed')
        .map(([name = '']) => name.replace(/^xnurse-(job@)?|\.\w+$/gu, '')),
      ...(told?.code === 0 ? { tasks: readJobs(known, told.text) } : {}),
    };
  }

  static async #mailWaiting(): Promise<number> {
    const queues = await Promise.all(
      ['active', 'deferred', 'incoming', 'maildrop'].map((name) => readdir(`/var/spool/postfix/${name}`, { recursive: true, withFileTypes: true }).then(
        (entries) => entries.filter((entry) => entry.isFile()).length,
      )),
    );
    return queues.reduce((sum, count) => sum + count, 0);
  }
}

if (import.meta.main) {
  const directory = process.env.STATE_DIRECTORY?.split(':').find((each) => each.endsWith('agent'))
    ?? '/var/lib/xnurse-panel-agent';
  const file = openKept(`${directory}/panel.db`, Date.now());
  const bootedAt = Number(/^btime (\d+)$/mu.exec(await readFile('/proc/stat', 'utf8'))![1]) * 1000;
  const quick = (command: readonly string[]) => run(command, 200_000);
  const guard = new Guard(quick);
  const resolver = new Resolver({ timeout: 2000, tries: 1 });
  resolver.setServers(['127.0.0.53']);
  const outside: AgentPorts['outside'] = async (name, body) => {
    const answer = await fetch(`http://outside/${name}`, {
      method: 'POST',
      unix: '/run/xnurse-panel-outside/outside.sock',
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(40_000),
    });
    const { value, message } = (await answer.json()) as { value?: unknown; message?: string };
    if (!answer.ok) {
      throw new Error(message ?? 'no answer');
    }
    return value;
  };
  const load = new Load({
    keys: () => readKeys(`${state}/github-keys.json`),
    renew: async () => {
      await run(['/usr/bin/systemctl', 'start', 'xnurse-github-keys.service']);
    },
    start: follow,
    file: '/var/lib/xnurse-load/runs.jsonl',
    now: Date.now,
  });
  const requests = new Requests(file, {
    hosts: Object.values(siteNames),
    country: async (address) => {
      const { text } = await quick([
        address.includes(':') ? '/usr/bin/geoiplookup6' : '/usr/bin/geoiplookup',
        address,
      ]);
      return /: ([A-Z]{2}),/u.exec(text)?.[1] ?? null;
    },
    // A name counts only when it leads to the same address again.
    names: async (address) => {
      const names = await resolver.reverse(address).catch(() => []);
      const same = await Promise.all(
        names.map((name) => (address.includes(':') ? resolver.resolve6(name) : resolver.resolve4(name)).then(
          (found) => found.map(networkOf).includes(networkOf(address)),
          () => false,
        )),
      );
      return names.filter((_, index) => same[index]);
    },
    close: (network, seconds) => guard.close(network, seconds),
    closedHours,
    own: Object.values(networkInterfaces())
      .flat()
      .map((each) => each!.address),
  });
  const tickets = new Tickets(
    file,
    {
      open: (issue) => outside('open', issue) as Promise<Issue>,
      states: (ids) => outside('states', { ids }) as Promise<IssueState[]>,
      comment: async (id, text) => {
        await outside('comment', { id, text });
      },
      reopen: async (id, text) => {
        await outside('reopen', { id, text });
      },
    },
    Agent.recount,
  );
  const faults = new Faults(file);
  const history = new History(file);
  const journal = new ActionJournal(file);
  const notice = new SiteNotice(
    file,
    async (words) => sendMail(mailSettings(await readFile('/etc/xnurse/api.env', 'utf8')), words),
    Number(process.env.NOTICE_AFTER ?? 300) * 1000,
  );
  // 038/FR-007: the same mail program and the same address as the notice of the site.
  const incidents = new IncidentNotice(
    file,
    async (words) => sendMail(mailSettings(await readFile('/etc/xnurse/api.env', 'utf8')), words),
  );
  const agent = new Agent({
    load,
    requests,
    tickets,
    faults,
    history,
    journal,
    cpus: new Cpus(file, history, new LinuxCpuSource()),
    guard,
    notice,
    outside,
    bootedAt,
    logs: new Logs(run),
  });

  /** Runs a work again and again. It never meets itself, and a failure never ends it. */
  const repeat = (everyMs: number, name: string, work: () => Promise<unknown>) => {
    const next = async () => {
      await work().catch((error: unknown) => process.stderr.write(`${name}: ${error instanceof Error ? error.message : 'failed'}\n`));
      setTimeout(next, everyMs);
    };
    next();
  };
  const place = requests.place('requests');
  const tail = new TailFile('/var/log/xnurse/requests.log', 5_000_000, place ?? undefined, true);
  const replay = new RequestReplay('/var/log/xnurse', requests);
  repeat(500, 'topics', async () => {
    agent.topics.tick(Date.now());
  });
  repeat(listenMs, 'requests', () => agent.listen(tail, 'requests'));
  repeat(10_000, 'request-recovery', async () => {
    if (await replay.step()) {
      agent.recount();
      requests.forgetHours();
    }
  });
  // The longest period of the summary is ready before somebody asks for it.
  setTimeout(() => repeat(3_600_000, 'request hours', () => requests.warm()), 30_000);
  repeat(10_000, 'action record', async () => journal.recover());
  repeat(60_000, 'guard', () => agent.protect());
  repeat(10_000, 'site notice', () => agent.warn());
  repeat(10_000, 'incident notice', () => incidents.see(faults.view(Date.now(), Infinity), Date.now()));
  setTimeout(
    () => repeat(Number(process.env.TICKETS_EVERY ?? 120) * 1000, 'tickets', () => agent.follow()),
    20_000,
  );
  repeat(3_600_000, 'prune', async () => {
    requests.prune(Date.now());
    faults.prune(Date.now());
    journal.prune(Date.now());
  });
  // The errors of the API since the last line that was read (038/FR-004).
  const errorJournal = new ErrorJournal(file, faults, requests.place('errors')?.offset ?? null);
  const errors = () => {
    const child = spawn('/usr/bin/journalctl', errorJournal.asked(Date.now()), { stdio: ['ignore', 'pipe', 'inherit'] });
    let rest = '';
    child.stdout.setEncoding('utf8').on('data', (part: string) => {
      const lines = `${rest}${part}`.split('\n');
      rest = lines.pop() ?? '';
      lines.forEach((line) => errorJournal.take(line));
    });
    child.on('error', () => {});
    child.on('close', () => setTimeout(errors, 5000));
  };
  errors();
  const end = () => {
    replay.close();
    history.flush();
    process.exit(0);
  };
  process.on('SIGTERM', end);
  process.on('SIGINT', end);

  Bun.serve({
    unix: '/run/xnurse-panel/agent.sock',
    // Bun cuts an answer after ten seconds, and a stop waits longer for the open requests. It takes
    // this value for a socket too, although its types do not name it.
    ...({ idleTimeout: 0 } as object),
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (request.method !== 'POST') {
        return pathname === '/snapshot'
          ? Response.json(agent.snapshot())
          : new Response(null, { status: 404 });
      }
      const body: unknown = await request.json().catch(() => null);
      if (pathname === '/log-export') {
        const asked = LogExport.read(body);
        if (!asked) return new Response(null, { status: 400 });
        try {
          return new Response(await new LogExport().stream(asked, request.signal), {
            headers: {
              'content-type': 'text/plain; charset=utf-8',
              'content-disposition': 'attachment; filename="logs.txt"',
              'cache-control': 'no-store',
              'x-accel-buffering': 'no',
            },
          });
        } catch {
          return new Response('Não foi possível abrir o histórico deste log.', { status: 503 });
        }
      }
      if (pathname === '/read') {
        const {
          follow: wanted,
          seen,
          owners,
        } = Object(body) as {
          follow?: string[];
          seen?: Record<string, number>;
          owners?: string[];
        };
        requests.own((owners ?? []).filter((each) => isIP(each) !== 0));
        const at = Date.now();
        const changed = agent.topics.changed(wanted ?? [], seen ?? {}, at);
        const sources = agent.topics.sources(wanted ?? [], seen ?? {});
        return Response.json({ at, changed, sources });
      }
      if (pathname === '/device') {
        const event = DeviceNotice.read(body);
        if (!event) return new Response(null, { status: 400 });
        await sendMail(mailSettings(await readFile('/etc/xnurse/api.env', 'utf8')), DeviceNotice.words(event));
        return Response.json({});
      }
      if (pathname === '/ask') {
        const ask = askOf(body);
        return ask ? Response.json(await agent.tell(ask)) : new Response(null, { status: 400 });
      }
      if (pathname === '/tail') {
        const { source, cursor } = Object(body) as { source?: unknown; cursor?: unknown };
        if (!isSource(source)) {
          return new Response(null, { status: 400 });
        }
        const resumed = LogCursor.read(source, cursor);
        if (!resumed.ok) return new Response(null, { status: 400 });
        const stop = new AbortController();
        const abort = () => stop.abort();
        request.signal.addEventListener('abort', abort, { once: true });
        if (request.signal.aborted) stop.abort();
        return new Response(
          new ReadableStream({
            start(stream) {
              Logs.follow(source, stop.signal, (lines) => {
                stream.enqueue(new TextEncoder().encode(`${JSON.stringify(lines)}\n`));
              }, resumed.after, (gap) => {
                if (!stop.signal.aborted) {
                  stream.enqueue(new TextEncoder().encode(`${JSON.stringify({ gap })}\n`));
                }
              });
            },
            cancel() {
              stop.abort();
              request.signal.removeEventListener('abort', abort);
            },
          }),
        );
      }
      if (pathname === '/load') {
        const { token, size } = Object(body) as { token?: unknown; size?: unknown };
        return Response.json(await load.tell(String(token ?? ''), size));
      }
      const name = pathname.slice('/actions/'.length);
      if (pathname.startsWith('/actions/') && isAction(name)) {
        const reply = await agent.act(name, body ?? undefined, request.headers.get('x-panel-visitor'));
        process.stdout.write(`action ${name}: ${reply.ok ? 'done' : 'failed'} ${reply.message}\n`);
        return Response.json(reply);
      }
      return new Response(null, { status: 404 });
    },
  });
}
