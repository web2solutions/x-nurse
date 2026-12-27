import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  readdir, readFile, readlink, stat, statfs,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { cpus, loadavg } from 'node:os';
import path from 'node:path';
import {
  administer, commands, isAction, type ActionName,
} from './actions.ts';
import {
  databaseView, readBackups, query, type Reading,
} from './database.ts';
import Explorer, { askOf } from './explorer.ts';
import Load, { follow, readKeys } from './load.ts';
import {
  coreUse, diskUse, memoryUse, processView, type HostView, type ProcessView, type Snapshot,
} from './metrics.ts';
import Nginx from './nginx.ts';
import { problemOf } from './nginx-settings.ts';
import { queriesView, statements, type QueriesReading } from './queries.ts';
import {
  readLines, readSteps, type ReleaseEvent, type ReleaseView,
} from './release.ts';
import { cacheView, pagesView } from './site.ts';
import type { DatabaseView, JobsView } from './views.ts';

const services = ['api', 'site'] as const;
const root = '/opt/xnurse';
const state = '/var/lib/xnurse';
const answerMs = 3000;
/** The statistics of the database change slowly, and each reading opens a connection. */
const databaseMs = 10_000;
const shownEvents = 20;

type Reply = { ok: boolean; message: string };
type Rpc = {
  call(method: string, input: object, done: (error: unknown, list: unknown) => void): void;
};
type Socket = {
  connect(file: string): void; close(): void; on(event: string, listener: () => void): void;
};

/** Runs a program and gives its exit code, the end of what it wrote, and its last line. */
function run(
  command: readonly string[],
  longest = 2000,
): Promise<{ code: number; text: string; last: string }> {
  return new Promise((resolve) => {
    const child = spawn(command[0]!, command.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    const keep = (part: Buffer) => { text = `${text}${part.toString()}`.slice(-longest); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', () => resolve({ code: 127, text: '', last: 'the command did not start' }));
    child.on('close', (code) => resolve({
      code: code ?? 1, text, last: text.trim().split('\n').at(-1)?.slice(0, 300) ?? '',
    }));
  });
}

/**
 * 035/FR-017 (T-038): the side of the panel with rights over the server. It answers only on a local
 * socket of the panel, reads measures, and runs the fixed actions of `actions.ts`, one at a time.
 */
export default class Agent {
  #cores = cpus();

  #busy = false;

  readonly #nginx = new Nginx();

  readonly #load: Load;

  #database: { at: number; reading: Reading | null; view: DatabaseView | null } = {
    at: 0, reading: null, view: null,
  };

  constructor(load: Load) {
    this.#load = load;
  }

  async snapshot(): Promise<Snapshot> {
    const processes = (await Promise.all(services.map((name) => Agent.#processes(name)))).flat();
    const [
      host, release, states, database, backups, nginx, jobs, mailWaiting, cache, pages,
    ] = await Promise.all([
      this.#host(processes), Agent.#release(), Agent.#services(), this.#readDatabase(),
      readBackups(`${state}/backups`), this.#nginx.view(),
      Agent.#jobs(), Agent.#mailWaiting(),
      run(['/usr/bin/redis-cli', '-s', '/run/redis/redis-server.sock', 'info'], 20_000)
        .then(({ text }) => cacheView(text)),
      readFile(`${root}/current/pages/.state.json`, 'utf8').then(pagesView, () => null),
    ]);
    return {
      at: Date.now(),
      host,
      processes,
      services: states,
      release,
      database,
      backup: backups[0] ?? null,
      backups,
      nginx,
      load: this.#load.view(),
      cache,
      pages,
      jobs,
      mailWaiting,
    };
  }

  async act(name: ActionName, settings?: unknown): Promise<Reply> {
    const problem = name === 'nginx-settings' ? problemOf(settings) : null;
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
          '/usr/bin/systemd-run', '--quiet', '--wait', '--collect', '--pipe',
          '--unit=xnurse-panel-action', ...command, ...extra,
        ]);
        if (result.code !== 0) {
          return {
            ok: false,
            message: result.code === 75 ? 'Outro trabalho está em curso no servidor. Tente de novo em instantes.'
              : result.last || `A ação terminou com o código ${result.code}.`,
          };
        }
        last = result.last;
      }
      return { ok: true, message: last };
    } finally {
      this.#busy = false;
    }
  }

  /**
   * The list of one PM2, by its own socket. The `connect` of PM2 is not used: it starts another PM2
   * when none listens, and the two then block each other.
   */
  static async #processes(service: string): Promise<ProcessView[]> {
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
      const end = (value: unknown) => { clearTimeout(timer); resolve(value); };
      socket.on('error', () => end([]));
      socket.connect(file);
      new Client(socket).call('getMonitorData', {}, (error, found) => end(error ? [] : found));
    });
    socket.close();
    return Promise.all((Array.isArray(list) ? list : []).map(async (entry) => {
      const view = processView(service, entry);
      const use = await readFile(`/proc/${view.pid}/io`, 'utf8').catch(() => '');
      return { ...view, ...diskUse(use) };
    }));
  }

  async #host(processes: readonly ProcessView[]): Promise<HostView> {
    const now = cpus();
    const perCore = coreUse(this.#cores, now);
    this.#cores = now;
    const disk = await statfs('/');
    const processBytes = processes.reduce((sum, { memoryBytes }) => sum + memoryBytes, 0);
    return {
      cpuPercent: perCore.length === 0 ? null
        : perCore.reduce((sum, value) => sum + value, 0) / perCore.length,
      perCore,
      load: loadavg(),
      memory: { ...memoryUse(await readFile('/proc/meminfo', 'utf8')), processBytes },
      disks: [{
        path: '/',
        totalBytes: disk.blocks * disk.bsize,
        usedBytes: (disk.blocks - disk.bfree) * disk.bsize,
      }],
    };
  }

  static async #release(): Promise<ReleaseView> {
    const named = async (link: string) => (
      readlink(`${root}/${link}`).then((target) => path.basename(target), () => null)
    );
    const [current, former] = await Promise.all([named('current'), named('former')]);
    // `xnurse-release` touches the directory of the version that it puts in use.
    const since = current === null ? null
      : await stat(`${root}/releases/${current}`).then(({ mtimeMs }) => mtimeMs, () => null);
    const text = (file: string) => readFile(file, 'utf8').catch(() => '');
    const [newest, running, history, steps] = await Promise.all([
      text(`${state}/update.json`),
      text('/run/xnurse-release.json'),
      text(`${state}/releases.jsonl`),
      run([
        '/usr/bin/journalctl', '--quiet', '--no-pager', '--identifier=xnurse-release', '--lines=30',
        '--output=json', '--output-fields=MESSAGE',
      ], 50_000),
    ]);
    const [now] = readLines<{ commit: string; at: number; pid: number }>(running);
    return {
      current,
      former,
      since,
      automatic: !existsSync(`${state}/update-off`),
      newest: readLines<NonNullable<ReleaseView['newest']>>(newest)[0] ?? null,
      // A release that was killed leaves its file, and no process.
      running: now && existsSync(`/proc/${now.pid}`) ? { commit: now.commit, at: now.at } : null,
      history: readLines<ReleaseEvent>(history).slice(-shownEvents).reverse(),
      steps: readSteps(steps.text),
    };
  }

  /** By the local socket, as the administrator of the database. The connection only reads. */
  async #readDatabase(): Promise<DatabaseView | null> {
    if (Date.now() - this.#database.at < databaseMs) {
      return this.#database.view;
    }
    const ask = async <Answer extends object>(name: string, sql: string) => {
      const { code, text } = await run([
        // Unlike `runuser`, it writes no session in the journal each time.
        '/usr/bin/setpriv', '--reuid=postgres', '--regid=postgres', '--init-groups', '/usr/bin/env',
        'PGOPTIONS=-c statement_timeout=2000 -c default_transaction_read_only=on',
        'PGCONNECT_TIMEOUT=3', 'PGAPPNAME=xnurse-panel',
        '/usr/bin/psql', '--no-psqlrc', '-qtAX', '-d', name, '-c', sql,
      ], 200_000);
      return code === 0 ? readLines<Answer>(text)[0] ?? null : null;
    };
    // The counts of the statements live outside the database of the product, and out of its copies.
    const [reading, counted] = await Promise.all([
      ask<Reading>('xnurse', query), ask<QueriesReading>('postgres', statements),
    ]);
    this.#database = {
      at: Date.now(),
      reading,
      view: reading && {
        ...databaseView(reading, this.#database.reading),
        queries: counted && queriesView(counted),
      },
    };
    return this.#database.view;
  }

  static async #jobs(): Promise<JobsView> {
    const { text } = await run([
      '/usr/bin/systemctl', 'list-units', '--all', '--plain', '--no-legend', '--no-pager',
      'xnurse-job@*', 'xnurse-backup.*',
    ], 20_000);
    const units = text.trim().split('\n').map((line) => line.replace(/^\W+/u, '').split(/\s+/u));
    return {
      active: units.filter(([name = '', , active]) => (
        name.endsWith('.timer') && active === 'active')).length,
      failed: units.filter(([, , active]) => active === 'failed')
        .map(([name = '']) => name.replace(/^xnurse-(job@)?|\.\w+$/gu, '')),
    };
  }

  static async #mailWaiting(): Promise<number> {
    const queues = await Promise.all(['active', 'deferred', 'incoming', 'maildrop'].map((name) => (
      readdir(`/var/spool/postfix/${name}`, { recursive: true, withFileTypes: true })
        .then((entries) => entries.filter((entry) => entry.isFile()).length, () => 0))));
    return queues.reduce((sum, count) => sum + count, 0);
  }

  static async #services(): Promise<Record<string, string>> {
    const units = {
      api: 'xnurse-api',
      site: 'xnurse-site',
      database: 'postgresql@16-main',
      nginx: 'nginx',
      cache: 'redis-server',
      mail: 'postfix@-',
      guard: 'fail2ban',
      firewall: 'nftables',
    };
    const states = await Promise.all(Object.entries(units).map(async ([name, unit]) => [
      name, (await run(['/usr/bin/systemctl', 'is-active', unit])).last || 'unknown',
    ]));
    return Object.fromEntries(states) as Record<string, string>;
  }
}

if (import.meta.main) {
  const load = new Load({
    keys: () => readKeys(`${state}/github-keys.json`),
    renew: async () => {
      await run(['/usr/bin/systemctl', 'start', 'xnurse-github-keys.service']);
    },
    start: follow,
    file: '/var/lib/xnurse-load/runs.jsonl',
    now: Date.now,
  });
  const agent = new Agent(load);
  const explorer = new Explorer(run, (sql) => administer(sql, 'xnurse'));
  Bun.serve({
    unix: '/run/xnurse-panel/agent.sock',
    // Bun cuts an answer after ten seconds, and a stop waits longer for the open requests. It takes
    // this value for a socket too, although its types do not name it.
    ...({ idleTimeout: 0 } as object),
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (request.method === 'GET' && pathname === '/snapshot') {
        return Response.json(await agent.snapshot());
      }
      if (request.method === 'GET' && pathname === '/nginx') {
        return Response.json(await Nginx.files());
      }
      if (request.method === 'POST' && pathname === '/explore') {
        const ask = askOf(await request.json().catch(() => null));
        return ask ? Response.json(await explorer.tell(ask)) : new Response(null, { status: 400 });
      }
      if (request.method === 'POST' && pathname === '/load') {
        const { token, size } = Object(await request.json().catch(() => null)) as {
          token?: unknown; size?: unknown;
        };
        return Response.json(await load.tell(String(token ?? ''), size));
      }
      const name = pathname.slice('/actions/'.length);
      if (request.method === 'POST' && pathname.startsWith('/actions/') && isAction(name)) {
        const settings: unknown = await request.json().catch(() => undefined);
        const reply = await agent.act(name, settings);
        process.stdout.write(`action ${name}: ${reply.ok ? 'done' : 'failed'} ${reply.message}\n`);
        return Response.json(reply);
      }
      return new Response(null, { status: 404 });
    },
  });
}
