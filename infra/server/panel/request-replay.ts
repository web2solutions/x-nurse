import { constants, createReadStream, openSync } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { readAsked, type Asked } from './origins.ts';

export type ReplayStats = {
  imported: number; duplicates: number; ambiguous: number;
  malformed: number; gaps: number; expired: number;
};
export type ReplayCheckpoint = {
  fileId: string; offset: number; stats: ReplayStats; finished: boolean; complete: boolean;
  from: number | null; to: number | null;
};
export type ReplayFile = {
  id: string; name: string; path: string; inode: number; size: number; compressed: boolean;
};
export type ReplayBatch = {
  file: ReplayFile; records: readonly Asked[]; offset: number;
  delta: Omit<ReplayStats, 'imported' | 'duplicates'>;
  finished: boolean; from: number | null; to: number | null;
};
/** The adapter commits rows, the decoded-byte checkpoint and actual insertion counts atomically. */
export interface ReplayPort {
  checkpoint(fileId: string): ReplayCheckpoint | null;
  legacyExists(record: Asked): boolean;
  commitHistorical(batch: ReplayBatch): ReplayCheckpoint;
  reportGap(gap: { fileId: string; name: string; reason: string }): void;
}
type ReplayOptions = {
  batchLines?: number; batchBytes?: number; maxLineBytes?: number; now?: () => number;
};
type Line = { bytes: number; text: string };
type Cursor = {
  file: ReplayFile; source: Readable; decoded: Readable; iterator: AsyncIterator<Line>;
  offset: number; resumeAt: number;
};
const chunkBytes = 16_384;
const retentionMs = 180 * 86_400_000;

/** Retained logs only. Current traffic stays with the live tail; this port has no actions. */
export default class RequestReplay {
  readonly #directory: string;

  readonly #port: ReplayPort;

  readonly #lines: number;

  readonly #bytes: number;

  readonly #maxLine: number;

  readonly #now: () => number;

  readonly #reported = new Set<string>();

  #cursor: Cursor | null = null;

  constructor(directory: string, port: ReplayPort, options: ReplayOptions = {}) {
    this.#directory = directory;
    this.#port = port;
    this.#lines = options.batchLines ?? 256;
    this.#bytes = options.batchBytes ?? 262_144;
    this.#maxLine = options.maxLineBytes ?? 65_536;
    this.#now = options.now ?? Date.now;
    const limits = [this.#lines, this.#bytes, this.#maxLine];
    if (!limits.every((value) => Number.isSafeInteger(value) && value > 0)) {
      throw new Error('Recovery batch limits must be positive safe integers.');
    }
  }

  async step(): Promise<ReplayCheckpoint | null> {
    if (!this.#cursor) {
      const files = await this.#files();
      const file = files.find((each) => !this.#port.checkpoint(each.id)?.finished);
      if (!file) return null;
      try { this.#cursor = this.#open(file); } catch {
        this.#gap(file.id, file.name, 'Archive moved or could not be opened safely; retry pending.');
        return null;
      }
    }
    const cursor = this.#cursor;
    const delta = {
      ambiguous: 0, malformed: 0, gaps: 0, expired: 0,
    };
    const records: Asked[] = [];
    let from: number | null = null;
    let to: number | null = null;
    let finished = false;
    let bytes = 0;
    let lines = 0;
    try {
      while (lines < this.#lines && bytes < this.#bytes) {
        // Reading and catch-up both obey the same bounded batch.
        // eslint-disable-next-line no-await-in-loop
        const next = await cursor.iterator.next();
        if (next.done) { finished = true; break; }
        lines += 1;
        bytes += next.value.bytes;
        cursor.offset += next.value.bytes;
        if (cursor.offset > cursor.resumeAt) {
          const record = readAsked(next.value.text);
          if (!record) delta.malformed += 1;
          else if (record.at < this.#now() - retentionMs) delta.expired += 1;
          else {
            from = Math.min(from ?? record.at, record.at);
            to = Math.max(to ?? record.at, record.at);
            const collision = !record.requestId && (this.#port.legacyExists(record)
              || records.some((each) => !each.requestId
                && JSON.stringify(each) === JSON.stringify(record)));
            if (collision) delta.ambiguous += 1;
            else records.push(record);
          }
        }
      }
    } catch {
      delta.gaps += 1;
      finished = true;
      this.#gap(cursor.file.id, cursor.file.name, 'Archive unreadable, corrupt or oversized; original retained.');
    }
    // Catch-up does not rewind an already committed durable checkpoint.
    const offset = Math.max(cursor.resumeAt, cursor.offset);
    let checkpoint: ReplayCheckpoint;
    try {
      checkpoint = this.#port.commitHistorical({
        file: cursor.file, records, offset, delta, finished, from, to,
      });
    } catch (error) {
      // The iterator advanced, but SQLite did not: resume from its durable checkpoint next time.
      this.close();
      throw error;
    }
    if (finished) this.close();
    return checkpoint;
  }

  close(): void {
    this.#cursor?.source.destroy();
    this.#cursor?.decoded.destroy();
    this.#cursor = null;
  }

  async #files(): Promise<ReplayFile[]> {
    let names: string[];
    try { names = await readdir(this.#directory); } catch {
      this.#gap(this.#directory, 'requests.log', 'Retained log directory is unavailable.');
      return [];
    }
    const files = await Promise.all(names.filter((name) => /^requests\.log\.[1-9]\d*(?:\.gz)?$/u.test(name))
      .map(async (name): Promise<ReplayFile | null> => {
        const filename = path.join(this.#directory, name);
        const found = await lstat(filename).catch(() => null);
        if (!found?.isFile() || found.isSymbolicLink()) {
          this.#gap(filename, name, 'Archive missing or not a regular file; it was not followed.');
          return null;
        }
        return {
          id: `${name}:${found.dev}:${found.ino}:${found.birthtimeMs}:${found.size}:${found.mtimeMs}`,
          name,
          path: filename,
          inode: found.ino,
          size: found.size,
          compressed: name.endsWith('.gz'),
        };
      }));
    return files.filter((file): file is ReplayFile => file !== null).sort((left, right) => (
      Number(right.name.split('.')[2]) - Number(left.name.split('.')[2]) || left.name.localeCompare(right.name)));
  }

  #open(file: ReplayFile): Cursor {
    // Native flags refuse a symlink substituted after lstat.
    // eslint-disable-next-line no-bitwise
    const fd = openSync(file.path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const source = createReadStream(file.path, { fd, autoClose: true, highWaterMark: chunkBytes });
    const decoded = file.compressed ? source.pipe(createGunzip({ chunkSize: chunkBytes })) : source;
    if (decoded !== source) source.on('error', (error) => decoded.destroy(error));
    return {
      file,
      source,
      decoded,
      iterator: this.#readLines(decoded),
      offset: 0,
      resumeAt: this.#port.checkpoint(file.id)?.offset ?? 0,
    };
  }

  async* #readLines(stream: Readable): AsyncGenerator<Line> {
    let rest = Buffer.alloc(0);
    // eslint-disable-next-line no-restricted-syntax
    for await (const piece of stream) {
      const buffer = Buffer.isBuffer(piece) ? piece : Buffer.from(piece as Uint8Array);
      rest = Buffer.concat([rest, buffer]);
      let newline = rest.indexOf(10);
      while (newline >= 0) {
        if (newline > this.#maxLine) throw new Error('Archive record exceeds the recovery bound.');
        yield { bytes: newline + 1, text: rest.subarray(0, newline).toString('utf8') };
        rest = rest.subarray(newline + 1);
        newline = rest.indexOf(10);
      }
      if (rest.length > this.#maxLine) throw new Error('Archive record exceeds the recovery bound.');
    }
    if (rest.length > 0) yield { bytes: rest.length, text: rest.toString('utf8') };
  }

  #gap(fileId: string, name: string, reason: string): void {
    const key = `${fileId}:${reason}`;
    if (this.#reported.has(key)) return;
    this.#port.reportGap({ fileId, name, reason });
    this.#reported.add(key);
  }
}
