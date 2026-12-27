import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  readFile, readlink, stat, statfs,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { cpus, loadavg } from 'node:os';
import path from 'node:path';
import { commands, isAction, type ActionName } from './actions.ts';
import {
  coreUse, diskUse, memoryUse, processView,
  type HostView, type ProcessView, type ReleaseView, type Snapshot,
} from './metrics.ts';

const services = ['api', 'site'] as const;
const root = '/opt/xnurse';
const answerMs = 3000;

type Reply = { ok: boolean; message: string };
type Rpc = {
  call(method: string, input: object, done: (error: unknown, list: unknown) => void): void;
};
type Socket = {
  connect(file: string): void; close(): void; on(event: string, listener: () => void): void;
};

/** Runs a program and gives its exit code and its last line. */
function run(command: readonly string[]): Promise<{ code: number; last: string }> {
  return new Promise((resolve) => {
    const child = spawn(command[0]!, command.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    const keep = (part: Buffer) => { text = `${text}${part.toString()}`.slice(-2000); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', () => resolve({ code: 127, last: 'the command did not start' }));
    child.on('close', (code) => resolve({
      code: code ?? 1, last: text.trim().split('\n').at(-1)?.slice(0, 300) ?? '',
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

  async snapshot(): Promise<Snapshot> {
    const processes = (await Promise.all(services.map((name) => Agent.#processes(name)))).flat();
    const [host, release, states] = await Promise.all([
      this.#host(processes), Agent.#release(), Agent.#services(),
    ]);
    return {
      at: Date.now(), host, processes, services: states, release,
    };
  }

  async act(name: ActionName): Promise<Reply> {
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
          '--unit=xnurse-panel-action', ...command,
        ]);
        if (result.code !== 0) {
          return {
            ok: false,
            message: result.code === 75 ? 'Um deploy está em curso. Tente de novo em instantes.'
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
    return {
      current, former, since, automatic: !existsSync('/var/lib/xnurse/update-off'),
    };
  }

  static async #services(): Promise<Record<string, string>> {
    const states = await Promise.all(services.map(async (name) => [
      name, (await run(['/usr/bin/systemctl', 'is-active', `xnurse-${name}`])).last || 'unknown',
    ]));
    return Object.fromEntries(states) as Record<string, string>;
  }
}

if (import.meta.main) {
  const agent = new Agent();
  Bun.serve({
    unix: '/run/xnurse-panel/agent.sock',
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (request.method === 'GET' && pathname === '/snapshot') {
        return Response.json(await agent.snapshot());
      }
      const name = pathname.slice('/actions/'.length);
      if (request.method === 'POST' && pathname.startsWith('/actions/') && isAction(name)) {
        const reply = await agent.act(name);
        process.stdout.write(`action ${name}: ${reply.ok ? 'done' : 'failed'} ${reply.message}\n`);
        return Response.json(reply);
      }
      return new Response(null, { status: 404 });
    },
  });
}
