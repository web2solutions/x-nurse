import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Merge duplicate worker records by source line, never by rounded percentages. */
export default class LcovReport {
  constructor(private readonly root: string) {}

  read(file: string): Map<string, Map<number, number>> {
    if (!existsSync(file)) throw new Error(`Coverage report missing: ${file}`);
    const records = new Map<string, Map<number, number>>();
    let source: string | undefined;
    let lines = new Map<number, number>();
    let lineTotal: number | undefined;
    let lineHits: number | undefined;
    const finish = (): void => {
      if (!source || lines.size === 0) throw new Error('Malformed LCOV: missing source or DA lines.');
      if (lineTotal === undefined || lineHits === undefined) {
        throw new Error(`Malformed LCOV: missing LF or LH counter for ${source}`);
      }
      if (lineTotal !== lines.size) throw new Error(`Malformed LCOV LF: ${source}`);
      const hits = [...lines.values()].filter((value) => value > 0).length;
      if (lineHits !== hits) {
        throw new Error(`Malformed LCOV LH: ${source}`);
      }
      const combined = records.get(source) ?? new Map<number, number>();
      lines.forEach((count, line) => combined.set(line, (combined.get(line) ?? 0) + count));
      records.set(source, combined);
      source = undefined;
      lines = new Map<number, number>();
      lineTotal = undefined;
      lineHits = undefined;
    };
    readFileSync(file, 'utf8').split(/\r?\n/u).forEach((record) => {
      if (!record || /^(TN|FN|FNDA|FNF|FNH|BRDA|BRF|BRH):/u.test(record)) return;
      if (record.startsWith('SF:')) {
        if (source) throw new Error('Malformed LCOV: unterminated source.');
        const absolute = path.resolve(this.root, record.slice(3));
        const relative = path.relative(this.root, absolute).split(path.sep).join('/');
        if (relative === '..' || relative.startsWith('../') || path.isAbsolute(relative)) {
          throw new Error(`LCOV source path outside repository: ${record.slice(3)}`);
        }
        source = relative;
      } else if (record.startsWith('DA:')) {
        const parsed = /^DA:(\d+),(\d+)(?:,[\w-]+)?$/u.exec(record);
        if (!source || !parsed) throw new Error(`Malformed LCOV DA: ${record}`);
        const line = Number(parsed[1]);
        const count = Number(parsed[2]);
        if (!Number.isSafeInteger(line) || line < 1 || !Number.isSafeInteger(count)) {
          throw new Error(`Malformed LCOV DA: ${record}`);
        }
        lines.set(line, (lines.get(line) ?? 0) + count);
      } else if (record.startsWith('LF:') || record.startsWith('LH:')) {
        if (!source || !/^L[FH]:\d+$/u.test(record)) throw new Error(`Malformed LCOV: ${record}`);
        const count = Number(record.slice(3));
        if (!Number.isSafeInteger(count)) throw new Error(`Malformed LCOV: ${record}`);
        if (record.startsWith('LF:')) {
          if (lineTotal !== undefined) throw new Error(`Malformed LCOV: duplicate LF for ${source}`);
          lineTotal = count;
        } else {
          if (lineHits !== undefined) throw new Error(`Malformed LCOV: duplicate LH for ${source}`);
          lineHits = count;
        }
      } else if (record === 'end_of_record') finish();
      else throw new Error(`Malformed LCOV line: ${record}`);
    });
    if (source) throw new Error(`Malformed LCOV: unterminated source ${source}`);
    if (records.size === 0) throw new Error('Coverage report has no LCOV source records.');
    return records;
  }
}
