import {
  afterEach, describe, expect, test,
} from 'bun:test';
import {
  mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import CoveragePolicy from './coverage-policy.ts';
import CoverageCli from './cli.ts';

const directories: string[] = [];

function fixture(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-160-coverage-'));
  directories.push(root);
  mkdirSync(path.join(root, 'packages/domain/src'), { recursive: true });
  return root;
}

function source(root: string, name: string, content: string): void {
  writeFileSync(path.join(root, 'packages/domain/src', name), content);
}

function lcov(root: string, name: string, lines: number[], covered: number): string {
  const file = path.join(root, 'coverage/lcov.info');
  mkdirSync(path.dirname(file), { recursive: true });
  const records = lines.map((line, index) => `DA:${line},${index < covered ? 1 : 0}`).join('\n');
  writeFileSync(file, `TN:\nSF:packages/domain/src/${name}\n${records}\nLF:${lines.length}\nLH:${covered}\nend_of_record\n`);
  return file;
}

afterEach(() => directories.splice(0).forEach((directory) => {
  rmSync(directory, { recursive: true, force: true });
}));

describe('010/FR-004 native global line coverage policy', () => {
  test('010/AC-004.1 accepts exactly 99% and rejects 98.999% without display rounding', () => {
    const root = fixture();
    source(root, 'many.ts', Array.from({ length: 100_000 }, () => 'void 0;').join('\n'));
    const report = lcov(root, 'many.ts', Array.from({ length: 100_000 }, (_, index) => index + 1), 99_000);
    expect(new CoveragePolicy(root).check(report).ratio).toBe(0.99);
    const text = Array.from({ length: 100_000 }, (_, index) => `DA:${index + 1},${index < 98_999 ? 1 : 0}`).join('\n');
    writeFileSync(report, `TN:\nSF:packages/domain/src/many.ts\n${text}\nLF:100000\nLH:98999\nend_of_record\n`);
    expect(() => new CoveragePolicy(root).check(report)).toThrow(/99%/u);
  });

  test('010/AC-004.2 rejects an unimported executable source even if the visible report is 100%', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;');
    source(root, 'unseen.ts', 'export const unseen = 2;');
    const report = lcov(root, 'seen.ts', [1], 1);
    expect(() => new CoveragePolicy(root).check(report)).toThrow(/unseen\.ts/u);
  });

  test('010/AC-004.2 rejects covered line positions beyond the physical source', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;\n');
    [2, 999_999].forEach((line) => {
      const report = lcov(root, 'seen.ts', [line], 1);
      expect(() => new CoveragePolicy(root).check(report)).toThrow(/line.*range|range.*line/u);
    });
    source(root, 'seen.ts', 'export const seen = 1;\r\nexport const next = 2;\r\n');
    const valid = lcov(root, 'seen.ts', [1, 2], 2);
    expect(new CoveragePolicy(root).check(valid).covered).toBe(2);
    const invalid = lcov(root, 'seen.ts', [3], 1);
    expect(() => new CoveragePolicy(root).check(invalid)).toThrow(/line.*range|range.*line/u);
  });

  test('010/AC-004.2 permits explicit type-only files without treating them as covered code', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;');
    source(root, 'types.ts', 'export interface Visible { value: string }\nexport type Alias = Visible;');
    const report = lcov(root, 'seen.ts', [1], 1);
    const result = new CoveragePolicy(root).check(report);
    expect(result.typeOnly).toEqual(['packages/domain/src/types.ts']);
    expect(result.total).toBe(1);
  });

  test('010/AC-004.2 rejects missing, malformed and stale reports', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;');
    const report = path.join(root, 'coverage/lcov.info');
    expect(() => new CoveragePolicy(root).check(report)).toThrow(/report/u);
    mkdirSync(path.dirname(report), { recursive: true });
    writeFileSync(report, 'SF:packages/domain/src/seen.ts\nDA:1,nope\nend_of_record\n');
    expect(() => new CoveragePolicy(root).check(report)).toThrow(/DA|LCOV/u);
    lcov(root, 'seen.ts', [1], 1);
    source(root, 'seen.ts', 'export const seen = 2;');
    utimesSync(report, 100, 100);
    utimesSync(path.join(root, 'packages/domain/src/seen.ts'), 200, 200);
    expect(() => new CoveragePolicy(root).check(report)).toThrow(/stale/u);
  });

  test('010/AC-004.2 rejects incomplete or contradictory LCOV line counters', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;');
    const report = lcov(root, 'seen.ts', [1], 1);
    [
      ['DA:0,1', 'LF:1', 'LH:1'],
      ['DA:1,9007199254740992', 'LF:1', 'LH:1'],
      ['DA:1,1', 'LF:1', 'LH:1', 'unexpected'],
      ['DA:1,1', 'LH:1'],
      ['DA:1,1', 'LF:1'],
      ['DA:1,1', 'LF:1', 'LF:2', 'LH:1'],
      ['DA:1,1', 'LF:1', 'LH:0', 'LH:1'],
      ['DA:1,1', 'LF:2', 'LH:1'],
      ['DA:1,1', 'LF:1', 'LH:0'],
    ].forEach((records) => {
      writeFileSync(report, ['SF:packages/domain/src/seen.ts', ...records, 'end_of_record', ''].join('\n'));
      expect(() => new CoveragePolicy(root).check(report)).toThrow(/LCOV/u);
    });
  });

  test('010/AC-004.2 distinguishes type-only syntax from runtime imports and re-exports', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;');
    source(root, 'types.ts', "import type { Thing } from './external.ts';\nexport type { Thing };\n");
    source(root, 'ambient.ts', 'export declare const version: string;');
    source(root, 'barrel.ts', "export { seen } from './seen.ts';\n");
    const report = lcov(root, 'seen.ts', [1], 1);
    expect(() => new CoveragePolicy(root).check(report)).toThrow(/barrel\.ts/u);
    source(root, 'barrel.ts', "export type { Thing } from './types.ts';\n");
    lcov(root, 'seen.ts', [1], 1);
    const result = new CoveragePolicy(root).check(report);
    expect(result.typeOnly).toEqual([
      'packages/domain/src/ambient.ts',
      'packages/domain/src/barrel.ts',
      'packages/domain/src/types.ts',
    ]);
    expect(result.total).toBe(1);
  });

  test('010/AC-004.2 merges duplicate workers by source line and normalizes source paths', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;\nexport const next = 2;');
    const report = path.join(root, 'coverage/lcov.info');
    mkdirSync(path.dirname(report), { recursive: true });
    writeFileSync(report, [
      `SF:${path.join(root, 'packages/domain/src/seen.ts')}`,
      'DA:1,1', 'DA:2,0', 'LF:2', 'LH:1', 'end_of_record',
      'SF:packages/domain/src/seen.ts', 'DA:1,0', 'DA:2,1',
      'LF:2', 'LH:1', 'end_of_record', '',
    ].join('\n'));
    const result = new CoveragePolicy(root).check(report);
    expect(result.total).toBe(2);
    expect(result.covered).toBe(2);
  });

  test('010/AC-004.2 rejects path traversal and a report with no executable line records', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;');
    const report = path.join(root, 'coverage/lcov.info');
    mkdirSync(path.dirname(report), { recursive: true });
    writeFileSync(report, 'SF:../outside.ts\nDA:1,1\nLF:1\nLH:1\nend_of_record\n');
    expect(() => new CoveragePolicy(root).check(report)).toThrow(/outside|path/u);
    writeFileSync(report, 'SF:packages/domain/src/seen.ts\nLF:0\nLH:0\nend_of_record\n');
    expect(() => new CoveragePolicy(root).check(report)).toThrow(/line|DA/u);
  });

  test('010/AC-004.1 reports the unrounded global result through the Bun command entry', () => {
    const root = fixture();
    source(root, 'seen.ts', 'export const seen = 1;');
    const report = lcov(root, 'seen.ts', [1], 1);
    expect(CoverageCli.execute(root, report)).toContain('1/1 (100.00%)');
    writeFileSync(report, 'SF:packages/domain/src/seen.ts\nDA:1,0\nLF:1\nLH:0\nend_of_record\n');
    expect(() => CoverageCli.execute(root, report)).toThrow(/99%/u);
  });
});
