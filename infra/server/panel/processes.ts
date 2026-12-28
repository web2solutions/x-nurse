import { readdir, readFile, readlink } from 'node:fs/promises';
import { safeText } from './safe-text.ts';

/** One process of the server (040/FR-005). Its environment is never read. */
export type ProcessRow = {
  pid: number;
  parent: number;
  name: string;
  command: string;
  user: string;
  state: string;
  cpuPercent: number;
  memoryBytes: number;
  threads: number;
  startedAt: number;
  /** The service of systemd that it belongs to. */
  unit: string | null;
  /** A thread of the system itself, which has no command. */
  kernel: boolean;
};

export type ConnectionView = {
  protocol: string; local: string; remote: string; state: string;
};

export type ProcessDetail = {
  pid: number;
  readBytes: number | null;
  writeBytes: number | null;
  /** Memory with the shared part divided by the processes that share it. */
  ownBytes: number | null;
  swapBytes: number | null;
  open: { count: number; most: number | null; files: string[]; pipes: number; sockets: number };
  connections: ConnectionView[];
  directory: string | null;
};

const ticks = 100;
const pageBytes = 4096;
const shownFiles = 200;

/** `/proc/PID/stat`. The name is between brackets, and can hold spaces and brackets. */
export function readStat(text: string): {
  name: string; state: string; parent: number; used: number; threads: number; started: number;
  memoryBytes: number;
} | null {
  const end = text.lastIndexOf(')');
  const rest = text.slice(end + 2).trim().split(' ');
  if (end < 0 || rest.length < 22) {
    return null;
  }
  const number = (index: number) => Number(rest[index]);
  return {
    name: text.slice(text.indexOf('(') + 1, end),
    state: rest[0]!,
    parent: number(1),
    used: number(11) + number(12),
    threads: number(17),
    started: number(19),
    memoryBytes: number(21) * pageBytes,
  };
}

/** The unit of a process: the last part of its group that names one. */
export const unitOf = (cgroup: string): string | null => (
  cgroup.trim().split('/').findLast((part) => part.endsWith('.service') || part.endsWith('.scope'))
    ?.replace(/\\x([\da-f]{2})/giu, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
  ?? null);

const states: Readonly<Record<string, string>> = {
  '01': 'ligada', '02': 'chamando', '03': 'recebendo', '04': 'fechando', '05': 'fechando', '06': 'fechada', '08': 'fechando', '09': 'fechando', '0A': 'escutando', '07': 'aberta',
};

/** An address of `/proc/net/tcp`: groups of four bytes, each written from the last to the first. */
export function readAddress(text: string): string {
  const [address = '', port = '0'] = text.split(':');
  const bytes = (address.match(/.{8}/gu) ?? []).flatMap((group) => (
    (group.match(/../gu) ?? []).reverse().map((each) => parseInt(each, 16))));
  const inside = bytes.length === 16 && bytes.slice(0, 10).every((each) => each === 0)
    && bytes[10] === 255;
  if (bytes.length === 4 || inside) {
    return `${bytes.slice(-4).join('.')}:${parseInt(port, 16)}`;
  }
  const groups = Array.from({ length: 8 }, (_, index) => (
    (bytes[index * 2]! * 256 + bytes[index * 2 + 1]!).toString(16)));
  // The longest run of zeros, as every other program writes it.
  const short = groups.join(':').replace(/\b0(?::0)+\b/u, ':').replace(/:{3,}/u, '::');
  return `[${short}]:${parseInt(port, 16)}`;
}

export function readSockets(text: string, protocol: string): Map<string, ConnectionView> {
  return new Map(text.trim().split('\n').slice(1).map((line) => {
    const parts = line.trim().split(/\s+/u);
    return [parts[9] ?? '', {
      protocol,
      local: readAddress(parts[1] ?? ''),
      remote: readAddress(parts[2] ?? ''),
      state: states[parts[3] ?? ''] ?? '',
    }] as const;
  }));
}

type Fixed = Pick<ProcessRow, 'command' | 'user' | 'unit' | 'kernel'> & { started: number };

/** Every process, from `/proc`. What does not change is read once for each process. */
export default class Processes {
  readonly #root: string;

  readonly #bootedAt: number;

  #fixed = new Map<number, Fixed>();

  #before: { at: number; used: ReadonlyMap<number, number> } | null = null;

  #users: Promise<Map<string, string>> | null = null;

  constructor(bootedAt: number, root = '/proc') {
    this.#bootedAt = bootedAt;
    this.#root = root;
  }

  async list(): Promise<ProcessRow[]> {
    const at = Date.now();
    const names = (await readdir(this.#root)).filter((name) => /^\d+$/u.test(name));
    const found = (await Promise.all(names.map((name) => this.#one(Number(name))))).flat();
    const used = new Map(found.map(({ row, spent }) => [row.pid, spent]));
    const before = this.#before;
    this.#before = { at, used };
    this.#fixed = new Map([...this.#fixed].filter(([pid]) => used.has(pid)));
    return found.map(({ row, spent }) => {
      const former = before?.used.get(row.pid);
      return {
        ...row,
        cpuPercent: former === undefined || spent < former || at <= before!.at ? 0
          : ((spent - former) / ticks / ((at - before!.at) / 1000)) * 100,
      };
    });
  }

  async #one(pid: number): Promise<{ row: ProcessRow; spent: number }[]> {
    const stat = readStat(await this.#text(pid, 'stat'));
    if (stat === null) {
      return [];
    }
    const known = this.#fixed.get(pid);
    const fixed = known?.started === stat.started ? known : await this.#about(pid, stat);
    this.#fixed.set(pid, fixed);
    const { started, ...rest } = fixed;
    return [{
      row: {
        pid,
        parent: stat.parent,
        name: stat.name,
        state: stat.state,
        cpuPercent: 0,
        memoryBytes: stat.memoryBytes,
        threads: stat.threads,
        startedAt: Math.round(this.#bootedAt + (started / ticks) * 1000),
        ...rest,
      },
      spent: stat.used,
    }];
  }

  async #about(
    pid: number,
    { started, parent }: { started: number; parent: number },
  ): Promise<Fixed> {
    this.#users ??= readFile('/etc/passwd', 'utf8').then((text) => new Map(text.split('\n')
      .map((line) => line.split(':')).map(([name = '', , id = '']) => [id, name])), () => new Map());
    const [command, status, cgroup, users] = await Promise.all([
      this.#text(pid, 'cmdline'), this.#text(pid, 'status'), this.#text(pid, 'cgroup'), this.#users,
    ]);
    const id = /^Uid:\s+(\d+)/mu.exec(status)?.[1] ?? '';
    return {
      started,
      command: safeText(command.replace(/\0+/gu, ' ').trim(), 600),
      user: users.get(id) ?? id,
      unit: unitOf(cgroup),
      kernel: pid === 2 || parent === 2,
    };
  }

  async detail(pid: number): Promise<ProcessDetail | null> {
    if (readStat(await this.#text(pid, 'stat')) === null) {
      return null;
    }
    const [use, memory, limits, directory, names, ...tables] = await Promise.all([
      this.#text(pid, 'io'),
      this.#text(pid, 'smaps_rollup'),
      this.#text(pid, 'limits'),
      readlink(`${this.#root}/${pid}/cwd`).catch(() => null),
      readdir(`${this.#root}/${pid}/fd`).catch(() => []),
      ...['tcp', 'tcp6', 'udp', 'udp6'].map(async (name) => (
        readSockets(await this.#text(pid, `net/${name}`), name.replace('6', '')))),
    ]);
    const targets = (await Promise.all(names.map((name) => (
      readlink(`${this.#root}/${pid}/fd/${name}`).catch(() => ''))))).filter(Boolean);
    const number = (text: string, pattern: RegExp, by = 1) => {
      const found = pattern.exec(text)?.[1];
      return found ? Number(found) * by : null;
    };
    const sockets = targets.flatMap((target) => /^socket:\[(\d+)\]$/u.exec(target)?.[1] ?? []);
    return {
      pid,
      readBytes: number(use, /^read_bytes: (\d+)$/mu),
      writeBytes: number(use, /^write_bytes: (\d+)$/mu),
      ownBytes: number(memory, /^Pss:\s+(\d+) kB$/mu, 1024),
      swapBytes: number(memory, /^SwapPss:\s+(\d+) kB$/mu, 1024),
      open: {
        count: names.length,
        most: number(limits, /^Max open files\s+(\d+)/mu),
        files: [...new Set(targets.filter((target) => target.startsWith('/')))]
          .sort().slice(0, shownFiles).map((target) => safeText(target, 300)),
        pipes: targets.filter((target) => target.startsWith('pipe:')).length,
        sockets: sockets.length,
      },
      connections: sockets.flatMap((inode) => tables.flatMap((table) => table.get(inode) ?? []))
        .slice(0, shownFiles),
      directory,
    };
  }

  #text(pid: number, name: string): Promise<string> {
    // A process can end between the list and this reading.
    return readFile(`${this.#root}/${pid}/${name}`, 'utf8').catch(() => '');
  }
}
