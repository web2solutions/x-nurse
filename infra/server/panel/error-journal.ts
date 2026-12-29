import type { Database } from 'bun:sqlite';
import type Faults from './faults.ts';
import { recordOf, type ErrorRecord } from './faults.ts';

const keptMs = 30 * 24 * 60 * 60_000;

const table = `
CREATE TABLE IF NOT EXISTS journal_place (name TEXT PRIMARY KEY, cursor TEXT NOT NULL) WITHOUT ROWID;
`;

/** `written` is when the journal received the line, in milliseconds. */
type Entry = { cursor: string; text: string; written: number };

/** The journal gives the bytes of a text that has a control character, such as a color of PM2. */
function entryOf(line: string): Entry | null {
  try {
    const {
      __CURSOR: cursor, MESSAGE: message, __REALTIME_TIMESTAMP: micros,
    } = JSON.parse(line) as Record<string, unknown>;
    const text = Array.isArray(message) ? Buffer.from(message as number[]).toString('utf8') : message;
    return typeof cursor === 'string' && typeof text === 'string'
      ? { cursor, text, written: Number(micros) / 1000 } : null;
  } catch {
    return null;
  }
}

/**
 * 038/AC-004.1: reads each error line of the API once, also after a restart of the agent. The place
 * is the cursor of the journal, never the time of an error: the line that stands for a storm is
 * written up to a minute after the error that it shows, so newer errors may come before it.
 */
export default class ErrorJournal {
  readonly #file: Database;

  readonly #faults: Faults;

  /** The time of the last error that a former version of the agent read, which had no cursor. */
  readonly #former: number | null;

  constructor(file: Database, faults: Faults, former: number | null) {
    this.#file = file;
    this.#faults = faults;
    this.#former = former;
    file.exec(table);
  }

  /** What to ask `journalctl` for. Without an index, all that the journal keeps (AC-005.2). */
  asked(now: number): string[] {
    const cursor = this.#cursor();
    return [
      '--quiet',
      '--no-pager',
      '--unit=xnurse-api.service',
      '--output=json',
      '--output-fields=MESSAGE',
      '--all',
      '--follow',
      '--lines=all',
      cursor === null
        ? `--since=@${Math.floor((this.#former ?? now - keptMs) / 1000)}`
        : `--after-cursor=${cursor}`,
      '--grep="kind":"error"',
    ];
  }

  /** Counts one line and keeps its place together, so a stop between the two is not possible. */
  take(line: string): void {
    const entry = entryOf(line);
    if (entry === null) {
      return;
    }
    const record = recordOf(entry.text);
    if (record?.kind !== 'error' || this.#isRead(record as ErrorRecord, entry.written)) {
      return;
    }
    this.#file.transaction(() => {
      this.#faults.add(record as ErrorRecord);
      this.#file.query('INSERT OR REPLACE INTO journal_place VALUES (?, ?)').run('errors', entry.cursor);
    })();
  }

  /**
   * Whether a former version, which kept only a time, counted this line. It passed over the line of
   * a storm whose error is older than that time, so one that was written later still counts.
   */
  #isRead(record: ErrorRecord, written: number): boolean {
    if (this.#former === null || this.#cursor() !== null) {
      return false;
    }
    const at = Date.parse(record.at);
    const isLate = record.meta?.hidden !== undefined && at < this.#former && written > this.#former;
    return at <= this.#former && !isLate;
  }

  #cursor(): string | null {
    return this.#file
      .query<{ cursor: string }, [string]>('SELECT cursor FROM journal_place WHERE name = ?')
      .get('errors')?.cursor ?? null;
  }
}
