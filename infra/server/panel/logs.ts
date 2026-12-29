import LogFollower from './log-follower.ts';
import LogCursor from './log-cursor.ts';
import { logSources, type LogSource } from './log-sources.ts';
import { readLines } from './release.ts';
import { safeText } from './safe-text.ts';

export type LogLevel = 'all' | 'warning' | 'error';
export type LogLine = {
  /** The place of the line in its log, to go on from it. */
  id: string;
  at: number | null;
  level: 'error' | 'warning' | 'info';
  from: string;
  text: string;
};
export type LogAsk = {
  source: LogSource;
  find: string;
  level: LogLevel;
  /** Older than this place. */
  before: string | null;
  /** The lines around this time, with no filter. */
  around: number | null;
};
export type LogView = { lines: LogLine[]; more: boolean };

export const pageLines = 200;
const most = 3_000_000;
const aroundMs = 30_000;

/** A line of an error, by its words, because a file has no level. */
export function levelOf(text: string): LogLine['level'] {
  if (/\b(error|fatal|panic|crit|emerg|alert|exception|unhandled|failed)\b/iu.test(text)) {
    return 'error';
  }
  return /\b(warn(?:ing)?|deprecated|refused|timeout|timed out|retry)\b/iu.test(text)
    ? 'warning'
    : 'info';
}

/** The time at the start of a line of nginx, PostgreSQL, or fail2ban. The server is in UTC. */
export function timeOf(text: string): number | null {
  const found = /^(\d{4})[-/](\d\d)[-/](\d\d)[ T](\d\d:\d\d:\d\d)/u.exec(text);
  const at = found ? Date.parse(`${found[1]}-${found[2]}-${found[3]}T${found[4]}Z`) : NaN;
  return Number.isNaN(at) ? null : at;
}

type Entry = {
  MESSAGE?: unknown;
  PRIORITY?: unknown;
  __CURSOR?: unknown;
  __REALTIME_TIMESTAMP?: unknown;
  _PID?: unknown;
  SYSLOG_IDENTIFIER?: unknown;
};

export function journalLine(entry: Entry, longest = 4000): LogLine {
  // A message with a byte that is no text comes as a list of numbers.
  const message = Array.isArray(entry.MESSAGE)
    ? Buffer.from(entry.MESSAGE as number[]).toString('utf8')
    : String(entry.MESSAGE ?? '');
  const priority = Number(entry.PRIORITY ?? 6);
  const level = (priority <= 3 && 'error') || (priority === 4 && 'warning') || levelOf(message);
  /* eslint-disable no-underscore-dangle */
  return {
    id: String(entry.__CURSOR ?? ''),
    at: Math.round(Number(entry.__REALTIME_TIMESTAMP) / 1000) || null,
    level,
    from: `${String(entry.SYSLOG_IDENTIFIER ?? '')} ${String(entry._PID ?? '')}`.trim(),
    text: safeText(message, longest),
  };
  /* eslint-enable no-underscore-dangle */
}

const fileLine = (text: string, id: string): LogLine => ({
  id,
  at: timeOf(text),
  level: levelOf(text),
  from: '',
  text: safeText(text),
});

const wanted = ({ find, level }: Pick<LogAsk, 'find' | 'level'>) => (line: LogLine): boolean => (level === 'all' || line.level === 'error' || line.level === level)
    && line.text.toLowerCase().includes(find.trim().toLowerCase());

function journal(source: LogSource): string[] {
  const { units = [], identifiers = [] } = logSources[source] as {
    units?: readonly string[];
    identifiers?: readonly string[];
  };
  return [
    '/usr/bin/journalctl',
    '--quiet',
    '--no-pager',
    '--output=json',
    '--output-fields=MESSAGE,PRIORITY,_PID,SYSLOG_IDENTIFIER',
    ...units.map((unit) => `--unit=${unit}`),
    ...identifiers.map((name) => `--identifier=${name}`),
  ];
}

export { LogCursor };

type Run = (command: readonly string[], longest: number) => Promise<{ code: number; text: string }>;

export default class Logs {
  readonly #run: Run;

  constructor(run: Run) {
    this.#run = run;
  }

  async read(ask: LogAsk): Promise<LogView> {
    const lines = 'file' in logSources[ask.source] ? await this.#file(ask) : await this.#journal(ask);
    if (ask.around !== null) {
      return { lines: lines.slice(-pageLines * 2), more: false };
    }
    const found = lines.filter(wanted(ask));
    return {
      lines: found.slice(-pageLines),
      more: lines.length > found.length || found.length > pageLines,
    };
  }

  async #journal({
    source, find, level, before, around,
  }: LogAsk): Promise<LogLine[]> {
    const looks = find.trim() !== '' || level !== 'all';
    const { text } = await this.#run(
      [
        ...journal(source),
        ...(around === null
          ? [
            '--reverse',
            `--lines=${looks ? 5000 : pageLines + 1}`,
            ...(before !== null && LogCursor.valid(before) ? [`--cursor=${before}`] : []),
          ]
          : [
            `--since=@${Math.floor((around - aroundMs) / 1000)}`,
            `--until=@${Math.ceil((around + aroundMs) / 1000)}`,
          ]),
      ],
      most,
    );
    const lines = readLines<Entry>(text).map((entry) => journalLine(entry));
    return (around === null ? lines.reverse() : lines).filter(({ id }) => id !== before);
  }

  /** The end of a file, with the number of each line from the end of the former page. */
  async #file({ source, before, around }: LogAsk): Promise<LogLine[]> {
    const { file } = logSources[source] as { file: string };
    const { text } = await this.#run(['/usr/bin/tail', '-c', String(most), file], most);
    const all = text.split('\n').filter(Boolean);
    let last: number | null = null;
    const lines = all.map((line) => {
      const made = fileLine(line, '');
      // The next lines of one message have no time of their own.
      last = made.at ?? last;
      return { ...made, at: last, id: `${last ?? 0}-${Bun.hash(line).toString(36)}` };
    });
    if (around !== null) {
      return lines.filter(({ at }) => at !== null && Math.abs(at - around) <= aroundMs);
    }
    const end = before === null ? -1 : lines.findIndex(({ id }) => id === before);
    return end < 0 ? lines : lines.slice(0, end);
  }

  /** The new lines, while somebody looks. The end of `stop` ends the program that gives them. */
  static follow(
    source: LogSource,
    stop: AbortSignal,
    onLines: (lines: LogLine[]) => void,
    after: string | null = null,
    onGap: (message: string) => void = () => {},
  ): void {
    if (stop.aborted) return;
    const { file } = logSources[source] as { file?: string };
    if (after !== null && !LogCursor.valid(after)) {
      onGap('O ponto de retomada não é válido. Consulte o histórico deste log.');
      return;
    }
    if (file && after !== null) {
      onGap('Este arquivo não permite retomar pelo ponto anterior. Consulte o histórico do intervalo.');
    }
    const command = file
      ? ['/usr/bin/tail', '-n', '0', '-F', file]
      : [...journal(source), '--follow', ...(after === null
        ? ['--lines=0'] : [`--after-cursor=${after}`, '--no-tail'])];
    const generation = crypto.randomUUID();
    let serial = 0;
    const follower = new LogFollower(command, (lines) => {
      const found = file
        ? lines.filter(Boolean).map((line) => {
          serial += 1;
          return fileLine(line, `${generation}-${serial}`);
        })
        : readLines<Entry>(lines.join('\n')).map((entry) => journalLine(entry));
      for (let start = 0; start < found.length && !stop.aborted; start += pageLines) {
        onLines(found.slice(start, start + pageLines));
      }
    }, () => onGap('O acompanhamento foi interrompido. Consulte o histórico antes de retomar.'));
    follower.start(stop);
  }
}
