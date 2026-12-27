/** The services that the panel follows, and the unit of systemd of each. */
export const units = {
  api: 'xnurse-api.service',
  site: 'xnurse-site.service',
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

export type UnitView = {
  key: ServiceKey;
  unit: string;
  state: string;
  since: number | null;
  restarts: number;
  pid: number;
  memoryBytes: number | null;
  cpuPercent: number | null;
};

export const unitsCommand: readonly string[] = [
  '/usr/bin/systemctl',
  'show',
  '--timestamp=unix',
  '--property=Id,ActiveState,ActiveEnterTimestamp,NRestarts,MainPID,MemoryCurrent,CPUUsageNSec',
  ...Object.values(units),
];

type Before = { at: number; used: ReadonlyMap<string, number> };

/**
 * One answer of systemctl for all the units, so that a reading starts one program and not twelve.
 */
export function readUnits(
  text: string,
  at: number,
  before: Before | null,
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
    const values = blocks.get(unit) ?? {};
    const nanoseconds = number(values.CPUUsageNSec);
    // A counter that was never started is the largest number that fits.
    const spent = nanoseconds !== null && nanoseconds < 1e18 ? nanoseconds : null;
    const former = before?.used.get(unit);
    if (spent !== null) {
      used.set(unit, spent);
    }
    const memory = number(values.MemoryCurrent);
    const since = number(values.ActiveEnterTimestamp?.replace('@', ''));
    return {
      key: key as ServiceKey,
      unit,
      state: values.ActiveState ?? 'unknown',
      since: since === null || since === 0 ? null : since * 1000,
      restarts: number(values.NRestarts) ?? 0,
      pid: number(values.MainPID) ?? 0,
      memoryBytes: memory !== null && memory < 1e15 ? memory : null,
      cpuPercent:
        spent !== null && former !== undefined && spent >= former && at > before!.at
          ? (spent - former) / ((at - before!.at) * 1e4)
          : null,
    };
  });
  return { views, now: { at, used } };
}
