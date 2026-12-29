import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import type { LoadLine } from './load-steps.ts';
import { sizeOf, type LoadSize } from './load-sizes.ts';
import { orderOf, type Key } from './order.ts';
import { readLines } from './release.ts';
import type { LoadRun, LoadView } from './views.ts';

const shown = 10;
const lib = '/usr/local/lib/xnurse';

/** The unit has no rights, no network but the local one, and gives way to the product. */
export const loadCommand = ({ visitors, seconds }: LoadSize): string[] => [
  // A release, a copy that the owner asked for, and a load never run together.
  '/usr/bin/flock', '-n', '-E', '75', '/run/xnurse-release.lock',
  '/usr/bin/systemd-run', '--quiet', '--wait', '--collect', '--pipe', '--unit=xnurse-load',
  ...[
    'DynamicUser=yes', 'Nice=10', 'CPUWeight=50', 'MemoryMax=400M', 'TasksMax=64',
    'RuntimeMaxSec=600', 'NoNewPrivileges=yes', 'ProtectSystem=strict', 'ProtectHome=yes',
    'PrivateDevices=yes', 'CapabilityBoundingSet=', 'RestrictAddressFamilies=AF_UNIX AF_INET',
    'IPAddressDeny=any', 'IPAddressAllow=127.0.0.0/8',
  ].map((property) => `--property=${property}`),
  '/opt/xnurse/bun/current/bun', '--use-system-ca', `${lib}/panel/load-generator.js`,
  String(visitors), String(seconds),
];

export type LoadPorts = {
  keys: () => readonly Key[];
  /** Brings the public keys of GitHub again. */
  renew: () => Promise<void>;
  start: (command: readonly string[], onText: (text: string) => void) => Promise<number>;
  file: string;
  now: () => number;
};
export type LoadReply = { status: number; message: string; load: LoadRun | null };

const renewMs = 60_000;
const refused: LoadReply = { status: 403, message: 'refused', load: null };

/** 035/AC-017.16 to AC-017.19 (T-042): the order of the CI, the test that runs, and the last. */
export default class Load {
  readonly #ports: LoadPorts;

  readonly #used: Map<string, number> = new Map();

  #now: LoadRun | null = null;

  #history: LoadRun[];

  #renewed = -Infinity;

  constructor(ports: LoadPorts) {
    this.#ports = ports;
    this.#history = Load.#kept(ports.file);
  }

  view(): LoadView {
    return { now: this.#now, history: this.#history };
  }

  /** 040/FR-021: an evidence link is not restricted to the recent overview. */
  find(at: number): LoadRun | null {
    if (this.#now?.at === at) return this.#now;
    try {
      return readLines<LoadRun>(readFileSync(this.#ports.file, 'utf8'))
        .find((run) => run.at === at && Array.isArray(run.steps)
          && typeof run.job === 'string' && Number.isFinite(run.visitors)
          && Number.isFinite(run.seconds)) ?? null;
    } catch {
      return null;
    }
  }

  /** With a size it starts a test. Without one it tells the state of the test of the same job. */
  async tell(token: string, value: unknown): Promise<LoadReply> {
    const order = await this.#check(token);
    if (order.status !== 'accepted') {
      return refused;
    }
    if (value === undefined || value === null) {
      const load = [this.#now, ...this.#history].find((run) => run?.job === order.run) ?? null;
      return { status: load ? 200 : 404, message: '', load };
    }
    const size = sizeOf(value);
    if (size === null) {
      return { status: 400, message: 'the size is not one of the list', load: null };
    }
    if (this.#used.has(order.id)) {
      return refused;
    }
    this.#forget();
    this.#used.set(order.id, order.ends);
    if (this.#now !== null) {
      return { status: 409, message: 'another test is running', load: null };
    }
    return this.#start(order.run, size);
  }

  /** The owner starts a test from the panel, with no CI (040/FR-014). */
  begin(value: unknown): LoadReply {
    const size = sizeOf(value);
    if (size === null) {
      return { status: 400, message: 'O tamanho não é um dos que existem.', load: null };
    }
    return this.#now === null ? this.#start('', size)
      : { status: 409, message: 'Outro teste está em andamento.', load: null };
  }

  #start(job: string, size: LoadSize): LoadReply {
    const run: LoadRun = {
      job, at: this.#ports.now(), ...size, steps: [], end: null,
    };
    this.#now = run;
    let rest = '';
    this.#ports.start(loadCommand(size), (text) => {
      const lines = `${rest}${text}`.split('\n');
      rest = lines.pop() ?? '';
      const [last] = readLines<LoadLine>(lines.join('\n')).slice(-1);
      if (last) {
        Object.assign(run, last);
      }
    }).catch(() => 1).then((code) => {
      // Without its last word the program was killed, or it never started.
      run.end ??= code === 75 ? 'busy' : 'broken';
      this.#now = null;
      this.#history = [run, ...this.#history].slice(0, shown);
      appendFileSync(this.#ports.file, `${JSON.stringify(run)}\n`);
    }).catch(() => { process.stderr.write('the result of the load was not kept\n'); });
    return { status: 202, message: 'started', load: run };
  }

  async #check(token: string) {
    const order = orderOf(token, this.#ports.keys(), this.#ports.now());
    if (order.status !== 'unknown-key' || this.#ports.now() - this.#renewed < renewMs) {
      return order;
    }
    // Anybody can name a key that does not exist, so this happens once a minute at most.
    this.#renewed = this.#ports.now();
    await this.#ports.renew();
    return orderOf(token, this.#ports.keys(), this.#ports.now());
  }

  #forget(): void {
    this.#used.forEach((ends, id) => {
      if (ends < this.#ports.now()) {
        this.#used.delete(id);
      }
    });
  }

  static #kept(file: string): LoadRun[] {
    try {
      return readLines<LoadRun>(readFileSync(file, 'utf8')).slice(-shown).reverse();
    } catch {
      return [];
    }
  }
}

/** The keys that xnurse-github-keys.service left. */
export function readKeys(file: string): Key[] {
  try {
    const { keys } = Object(JSON.parse(readFileSync(file, 'utf8'))) as { keys?: unknown };
    return Array.isArray(keys) ? keys as Key[] : [];
  } catch {
    return [];
  }
}

/** Starts a program and gives what it writes while it runs. Its errors go to the journal. */
export const follow: LoadPorts['start'] = (command, onText) => new Promise((resolve) => {
  const child = spawn(command[0]!, command.slice(1), { stdio: ['ignore', 'pipe', 'inherit'] });
  child.stdout.on('data', (part: Buffer) => onText(part.toString()));
  child.on('error', () => resolve(127));
  child.on('close', (code) => resolve(code ?? 1));
});
