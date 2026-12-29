import { constants } from 'node:fs';
import { open, readdir, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import {
  journalLine, levelOf, timeOf, type LogLevel, type LogLine,
} from './logs.ts';
import { logSources, type LogSource } from './log-sources.ts';
import { safeText } from './safe-text.ts';

export type LogExportAsk = {
  source: LogSource; find: string; level: LogLevel; from: number; to: number;
};
type OpenFile = { handle: FileHandle; size: number; compressed: boolean; at: number };
type SourceLines = AsyncGenerator<string, void>;
const day = 86_400_000;
const longestLine = 3_000_000;
const bufferBytes = 65_536;

/** A finite export reads only allowlisted sources; the caller never supplies a path or command. */
export default class LogExport {
  readonly #files: Partial<Record<LogSource, string>>;

  constructor(files: Partial<Record<LogSource, string>> = {}) {
    this.#files = files;
  }

  static read(value: unknown, now = Date.now()): LogExportAsk | null {
    const input = Object(value) as Record<string, unknown>;
    const to = input.to === undefined ? now : input.to;
    const from = input.from === undefined && typeof to === 'number'
      ? Math.max(0, to - 30 * day) : input.from;
    return typeof input.source === 'string' && Object.hasOwn(logSources, input.source)
      && typeof input.find === 'string' && input.find.length <= 200
      && (input.level === 'all' || input.level === 'warning' || input.level === 'error')
      && typeof from === 'number' && Number.isSafeInteger(from) && from >= 0
      && typeof to === 'number' && Number.isSafeInteger(to) && to > from && to < 1e14
      && to - from <= 30 * day
      ? {
        source: input.source as LogSource, find: input.find, level: input.level, from, to,
      } : null;
  }

  async stream(ask: LogExportAsk, stop: AbortSignal): Promise<ReadableStream<Uint8Array>> {
    const local = new AbortController();
    const signal = AbortSignal.any([stop, local.signal]);
    const records = this.#records(ask, signal);
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await records.next();
          if (next.done) controller.close();
          else controller.enqueue(next.value);
        } catch (error) { controller.error(error); local.abort(); }
      },
      async cancel() {
        local.abort();
        await records.return(undefined);
      },
    }, { highWaterMark: bufferBytes, size: (chunk) => chunk?.byteLength ?? 0 });
  }

  async* #records(ask: LogExportAsk, stop: AbortSignal): AsyncGenerator<Uint8Array, void> {
    const encode = (text: string) => new TextEncoder().encode(text);
    const configured = logSources[ask.source] as { file?: string };
    const file = this.#files[ask.source] ?? configured.file;
    const source = file ? LogExport.#fileLines(file, stop) : LogExport.#journalLines(ask, stop);
    let count = 0;
    let unknown = 0;
    yield encode(`# ${logSources[ask.source].name}\n# Período [${new Date(ask.from).toISOString()}, ${new Date(ask.to).toISOString()})\n# Conteúdo retido na fonte; ausência de linhas não comprova cobertura contínua.\n`);
    try {
      // Each yielded line is the backpressure boundary, rather than the complete log.
      // eslint-disable-next-line no-restricted-syntax
      for await (const line of source) {
        stop.throwIfAborted();
        if (line.at === null) unknown += 1;
        else if (line.at >= ask.from && line.at < ask.to
          && (ask.level === 'all' || line.level === 'error' || line.level === ask.level)
          && line.text.toLowerCase().includes(ask.find.trim().toLowerCase())) {
          count += 1;
          yield encode(`${new Date(line.at).toISOString()} ${line.level} ${line.from} ${line.text}\n`);
        }
      }
      stop.throwIfAborted();
      yield encode(`# Exportação concluída: ${count} linhas. ${unknown} linhas sem horário não puderam ser atribuídas ao período.\n`);
    } finally { await source.return(undefined); }
  }

  static async* #fileLines(file: string, stop: AbortSignal): AsyncGenerator<LogLine, void> {
    const directory = path.dirname(file);
    const basename = path.basename(file);
    const entries = await readdir(directory, { withFileTypes: true });
    const files: OpenFile[] = [];
    try {
      // Opening a descriptor first fixes the inode and size across rename-based rotations.
      await entries.reduce(async (previous, entry) => {
        await previous;
        stop.throwIfAborted();
        if (entry.name !== basename
          && (!entry.name.startsWith(`${basename}.`)
            || !/^\.\d+(?:\.gz)?$/u.test(entry.name.slice(basename.length)))) return;
        if (files.length >= 128) throw new Error('A fonte excede o número seguro de rotações.');
        // The final path component must not follow a symlink into another log or file.
        // eslint-disable-next-line no-bitwise
        const flags = constants.O_RDONLY | constants.O_NOFOLLOW;
        const handle = await open(path.join(directory, entry.name), flags);
        try {
          const stat = await handle.stat();
          if (!stat.isFile()) throw new Error('A fonte de log não é um arquivo regular.');
          files.push({
            handle, size: stat.size, compressed: entry.name.endsWith('.gz'), at: stat.mtimeMs,
          });
        } catch (error) { await handle.close(); throw error; }
      }, Promise.resolve());
      if (files.length === 0) throw new Error('A fonte de log não está disponível.');
      files.sort((one, other) => one.at - other.at);
      // eslint-disable-next-line no-restricted-syntax
      for (const opened of files) {
        const raw = LogExport.#fileStream(opened, stop);
        const compressed = new TransformStream<Uint8Array, BufferSource>({
          transform(chunk, controller) { controller.enqueue(new Uint8Array(chunk)); },
        });
        const stream = opened.compressed
          ? raw.pipeThrough(compressed).pipeThrough(new DecompressionStream('gzip')) : raw;
        let previous: number | null = null;
        // Sequential reads keep file order and preserve downstream backpressure.
        // eslint-disable-next-line no-restricted-syntax, no-await-in-loop
        for await (const text of LogExport.#lines(stream, stop)) {
          previous = timeOf(text) ?? previous;
          yield {
            id: '', at: previous, level: levelOf(text), from: '', text: safeText(text, longestLine),
          };
        }
      }
    } finally { await Promise.all(files.map(({ handle }) => handle.close())); }
  }

  static #fileStream(file: OpenFile, stop: AbortSignal): ReadableStream<Uint8Array> {
    let position = 0;
    return new ReadableStream({
      async pull(controller) {
        stop.throwIfAborted();
        if (position >= file.size) { controller.close(); return; }
        const buffer = Buffer.alloc(Math.min(bufferBytes, file.size - position));
        const { bytesRead } = await file.handle.read(buffer, 0, buffer.length, position);
        if (bytesRead === 0) {
          throw new Error('O arquivo foi truncado durante a exportação. Repita a leitura.');
        }
        position += bytesRead;
        controller.enqueue(buffer.subarray(0, bytesRead));
      },
    }, { highWaterMark: bufferBytes, size: (chunk) => chunk?.byteLength ?? 0 });
  }

  static async* #journalLines(ask: LogExportAsk, stop: AbortSignal): AsyncGenerator<LogLine, void> {
    const source = logSources[ask.source] as {
      units?: readonly string[]; identifiers?: readonly string[];
    };
    const child = Bun.spawn([
      '/usr/bin/journalctl', '--quiet', '--no-pager', '--output=json',
      '--output-fields=MESSAGE,PRIORITY,_PID,SYSLOG_IDENTIFIER',
      `--since=@${ask.from / 1000}`, `--until=@${ask.to / 1000}`, '--all',
      ...(source.units ?? []).map((unit) => `--unit=${unit}`),
      ...(source.identifiers ?? []).map((name) => `--identifier=${name}`),
    ], { stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' });
    const terminate = () => { child.kill(); };
    stop.addEventListener('abort', terminate, { once: true });
    if (stop.aborted) terminate();
    try {
      // eslint-disable-next-line no-restricted-syntax
      for await (const text of LogExport.#lines(child.stdout, stop)) {
        yield journalLine(JSON.parse(text), longestLine);
      }
      if (await child.exited !== 0 && !stop.aborted) throw new Error('O journal interrompeu a exportação.');
    } finally {
      stop.removeEventListener('abort', terminate);
      terminate();
      await child.exited;
    }
  }

  static async* #lines(stream: ReadableStream<Uint8Array>, stop: AbortSignal): SourceLines {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    try {
      let ended = false;
      while (!ended) {
        stop.throwIfAborted();
        // Reading the next chunk only after consumption bounds the queue to one log chunk.
        // eslint-disable-next-line no-await-in-loop
        const result = await reader.read();
        ended = result.done;
        pending += ended ? decoder.decode() : decoder.decode(result.value, { stream: true });
        let newline = pending.indexOf('\n');
        while (newline !== -1) {
          if (newline > longestLine) throw new Error('Uma linha excede o limite seguro de exportação.');
          const line = pending.slice(0, newline);
          pending = pending.slice(newline + 1);
          if (line) yield line;
          newline = pending.indexOf('\n');
        }
        if (pending.length > longestLine) throw new Error('Uma linha excede o limite seguro de exportação.');
      }
      if (pending) yield pending;
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
}
