import type { MailSummary } from './mail-stats.ts';
import type { ReleaseView } from './release.ts';
import type { LogicalCpuView } from './cpus.ts';
import type {
  BackupView, CacheView, DatabaseView, JobsView, LoadView, NginxView, PagesView,
} from './views.ts';

/** What the panel shows (035/FR-017). Nothing of the environment of a process is here. */
export type ProcessView = {
  service: string;
  name: string;
  id: number;
  pid: number;
  status: string;
  cpuPercent: number;
  memoryBytes: number;
  restarts: number;
  startedAt: number;
  readBytes: number | null;
  writeBytes: number | null;
};

export type VolumeView = { path: string; totalBytes: number; usedBytes: number };

export type HostView = {
  cpuPercent: number | null;
  perCore: number[];
  /** Identified current CPUs and retained earlier epochs; absent on a legacy reading. */
  cpus?: LogicalCpuView[];
  load: number[];
  /** `cacheBytes` is free for whoever needs it, so it is not in `usedBytes`. */
  memory: { totalBytes: number; usedBytes: number; cacheBytes: number; processBytes: number };
  disks: VolumeView[];
  /** Null in the first reading. */
  network: { inPerSecond: number; outPerSecond: number } | null;
  bootedAt: number;
};

export type Snapshot = {
  at: number;
  host: HostView;
  processes: ProcessView[];
  services: Record<string, string>;
  release: ReleaseView;
  database: DatabaseView | null;
  /** The newest of the copies below, or null. */
  backup: BackupView | null;
  backups: BackupView[];
  nginx: NginxView;
  load: LoadView;
  /** Null while Redis does not answer: the API then reads from the database. */
  cache: CacheView | null;
  /** Null while the version in use makes no page. */
  pages: PagesView | null;
  jobs: JobsView;
  /** Messages of the server that wait for the relay. */
  mailWaiting: number;
  /** 048/FR-019: the mail of the last 24 hours. */
  mail?: MailSummary;
};
/** Only fresh successful topic readings belong to rule evaluation. Missing keys are unknown. */
export type PartialSnapshot = Pick<Snapshot, 'at'> & Partial<Omit<Snapshot, 'at'>>;

const finite = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const record = (value: unknown): Record<string, unknown> => (
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : {}
);

/**
 * One entry of the list of PM2, field by field. The list also holds the environment of the process,
 * with every secret of the API, so nothing is ever copied from it as a whole.
 */
export function processView(service: string, entry: unknown): ProcessView {
  const source = record(entry);
  const state = record(source.pm2_env);
  const monitor = record(source.monit);
  return {
    service,
    name: String(source.name ?? ''),
    id: finite(source.pm_id),
    pid: finite(source.pid),
    status: String(state.status ?? 'unknown'),
    cpuPercent: finite(monitor.cpu),
    memoryBytes: finite(monitor.memory),
    restarts: finite(state.restart_time),
    startedAt: finite(state.pm_uptime),
    readBytes: null,
    writeBytes: null,
  };
}

/** The bytes that a process read from and wrote to the disk, from `/proc/PID/io`. */
export function diskUse(text: string): Pick<ProcessView, 'readBytes' | 'writeBytes'> {
  const field = (name: string): number | null => {
    const found = new RegExp(`^${name}: (\\d+)$`, 'mu').exec(text);
    return found ? Number(found[1]) : null;
  };
  return { readBytes: field('read_bytes'), writeBytes: field('write_bytes') };
}

/** Total and used memory from `/proc/meminfo`. The cache that the system gives back is free. */
export function memoryUse(
  text: string,
): { totalBytes: number; usedBytes: number; cacheBytes: number } {
  const field = (name: string): number => (
    Number(new RegExp(`^${name}:\\s+(\\d+) kB$`, 'mu').exec(text)?.[1] ?? 0) * 1024
  );
  const totalBytes = field('MemTotal');
  const available = field('MemAvailable');
  return {
    totalBytes,
    usedBytes: Math.max(0, totalBytes - available),
    cacheBytes: Math.max(0, available - field('MemFree')),
  };
}

/** The bytes that came and went, from `/proc/net/dev`, without the ones of the server to itself. */
export function networkUse(text: string): { received: number; sent: number } {
  return text.split('\n').flatMap((line) => {
    const [name = '', rest] = line.split(':');
    return rest === undefined || name.trim() === 'lo' ? [] : [rest.trim().split(/\s+/u).map(Number)];
  }).reduce((sum, values) => ({
    received: sum.received + (values[0] ?? 0), sent: sum.sent + (values[8] ?? 0),
  }), { received: 0, sent: 0 });
}

type Times = {
  times: { user: number; nice: number; sys: number; idle: number; irq: number };
};

/** The use of each core between two readings. The first reading has none. */
export function coreUse(before: readonly Times[], now: readonly Times[]): number[] {
  if (before.length !== now.length) {
    return [];
  }
  return now.map(({ times }, index) => {
    const former = before[index]!.times;
    const total = Object.values(times).reduce((sum, value) => sum + value, 0)
      - Object.values(former).reduce((sum, value) => sum + value, 0);
    const idle = times.idle - former.idle;
    return total <= 0 ? 0 : Math.max(0, Math.min(100, (1 - idle / total) * 100));
  });
}
