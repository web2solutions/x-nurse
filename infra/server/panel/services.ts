/** The services that the panel follows, and the unit of systemd of each. */
export const units = {
  api: 'xnurse-api.service',
  // The site has no program that stays up (035/FR-016): the socket says whether it is on.
  site: 'xnurse-site.socket',
  database: 'postgresql@16-main.service',
  nginx: 'nginx.service',
  cache: 'redis-server.service',
  mail: 'postfix@-.service',
  guard: 'fail2ban.service',
  firewall: 'nftables.service',
  panel: 'xnurse-panel.service',
  agent: 'xnurse-panel-agent.service',
  outside: 'xnurse-panel-outside.service',
  data: 'xnurse-pg-view.service',
} as const;

export type ServiceKey = keyof typeof units;

/**
 * The unit whose programs are measured, when it is not the one that says whether the service
 * is on.
 */
const programs: Partial<Record<ServiceKey, string>> = { site: 'xnurse-site.service' };

export type UnitView = {
  key: ServiceKey;
  unit: string;
  state: string;
  since: number | null;
  restarts: number;
  pid: number;
  /** Its programs and their data. */
  memoryBytes: number | null;
  /** Files that Linux keeps in memory for it, and gives back when somebody needs the place. */
  cacheBytes: number | null;
  cpuPercent: number | null;
  /** The state of the program, when the service is on without it (035/FR-016). */
  program?: string;
};

export const unitsCommand: readonly string[] = [
  '/usr/bin/systemctl',
  'show',
  '--timestamp=unix',
  '--property=Id,ActiveState,ActiveEnterTimestamp,NRestarts,MainPID,MemoryCurrent,CPUUsageNSec,ControlGroup',
  ...Object.values(units),
  ...Object.values(programs),
];

/** The part of `memory.stat` that Linux can give back. The memory that programs share is not. */
export function cacheOf(stat: string): number | null {
  const field = (name: string) => Number(new RegExp(`^${name} (\\d+)$`, 'mu').exec(stat)?.[1] ?? NaN);
  const bytes = field('file') - field('shmem');
  return Number.isNaN(bytes) ? null : Math.max(0, bytes);
}

type Before = { at: number; used: ReadonlyMap<string, number> };

/**
 * One answer of systemctl for all the units, so that a reading starts one program and not twelve.
 */
export function readUnits(
  text: string,
  at: number,
  before: Before | null,
  /** The `memory.stat` of each control group. */
  stats: ReadonlyMap<string, string> = new Map(),
): {
    views: UnitView[];
    now: Before;
  } {
  const used = new Map<string, number>();
  const blocks = new Map(
    text
      .trim()
      .split(/\n\n+/u)
      .map((block) => {
        const values = Object.fromEntries(
          block.split('\n').map((line) => {
            const place = line.indexOf('=');
            return [line.slice(0, place), line.slice(place + 1)];
          }),
        ) as Record<string, string>;
        return [values.Id ?? '', values];
      }),
  );
  const number = (value: string | undefined) => (/^\d+$/u.test(value ?? '') ? Number(value) : null);
  const views = Object.entries(units).map(([key, unit]): UnitView => {
    const own = blocks.get(unit) ?? {};
    const program = programs[key as ServiceKey];
    const values = program ? blocks.get(program) ?? {} : own;
    // A socket that waits for a program that cannot run is not on.
    const broken = program !== undefined && own.ActiveState === 'active'
      && (values.ActiveState === 'failed'
        || (values.ActiveState === 'activating' && Number(values.NRestarts) > 0));
    const nanoseconds = number(values.CPUUsageNSec);
    // A counter that was never started is the largest number that fits.
    const spent = nanoseconds !== null && nanoseconds < 1e18 ? nanoseconds : null;
    const former = before?.used.get(unit);
    if (spent !== null) {
      used.set(unit, spent);
    }
    const memory = number(values.MemoryCurrent);
    const total = memory !== null && memory < 1e15 ? memory : null;
    const cache = total === null ? null : cacheOf(stats.get(values.ControlGroup ?? '') ?? '');
    const since = number(own.ActiveEnterTimestamp?.replace('@', ''));
    return {
      key: key as ServiceKey,
      unit,
      ...(program ? { program: values.ActiveState ?? 'unknown' } : {}),
      state: broken ? values.ActiveState! : own.ActiveState ?? 'unknown',
      since: since === null || since === 0 ? null : since * 1000,
      restarts: number(values.NRestarts) ?? 0,
      pid: number(values.MainPID) ?? 0,
      memoryBytes: total === null ? null : Math.max(0, total - (cache ?? 0)),
      cacheBytes: cache,
      cpuPercent:
        spent !== null && former !== undefined && spent >= former && at > before!.at
          ? (spent - former) / ((at - before!.at) * 1e4)
          : null,
    };
  });
  return { views, now: { at, used } };
}
