/** The scheduled jobs of the server, as systemd counts them (040/FR-025). */
export type JobView = {
  /** The name of the unit, without its kind. */
  key: string;
  active: boolean;
  nextAt: number | null;
  startedAt: number | null;
  endedAt: number | null;
  running: boolean;
  /** `success`, or the word of systemd for what went wrong. Null while it never ran. */
  result: string | null;
};

const command = '/usr/bin/systemctl';
export const timersCommand = [
  command, 'list-timers', '--all', '--no-pager', '--output=json', 'xnurse-job@*', 'xnurse-backup.*', 'xnurse-update.*',
] as const;
export const jobsCommand = (units: readonly string[]): string[] => [
  command, 'show', '--timestamp=unix', '--property=Id,ActiveState,Result,ExecMainStartTimestamp,ExecMainExitTimestamp', ...units,
];

type Timer = { unit: string; activates: string; next: number | null };

export function readTimers(text: string): Timer[] {
  const rows: unknown = JSON.parse(text.trim() || '[]');
  return (Array.isArray(rows) ? rows : []).flatMap((row: Record<string, unknown>) => (
    typeof row.unit === 'string' && typeof row.activates === 'string'
    // systemd counts in microseconds, and a timer without a next time has none or zero.
      ? [{
        unit: row.unit,
        activates: row.activates,
        next: Number(row.next) > 0 ? Math.round(Number(row.next) / 1000) : null,
      }]
      : []));
}

export function readJobs(timers: readonly Timer[], text: string): JobView[] {
  const blocks = new Map(text.trim().split(/\n\n+/u).map((block) => {
    const values = Object.fromEntries(block.split('\n').map((line) => {
      const place = line.indexOf('=');
      return [line.slice(0, place), line.slice(place + 1)];
    })) as Record<string, string>;
    return [values.Id ?? '', values];
  }));
  const time = (value: string | undefined) => {
    const seconds = Number(value?.replace('@', ''));
    return value && Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
  };
  return timers.map(({ activates, next }) => {
    const values = blocks.get(activates) ?? {};
    const startedAt = time(values.ExecMainStartTimestamp);
    return {
      key: activates.replace(/^xnurse-(?:job@)?|\.service$/gu, ''),
      active: next !== null,
      nextAt: next,
      startedAt,
      endedAt: time(values.ExecMainExitTimestamp),
      running: ['activating', 'active'].includes(values.ActiveState ?? ''),
      result: startedAt === null ? null : values.Result ?? null,
    };
  }).sort((one, other) => one.key.localeCompare(other.key));
}
