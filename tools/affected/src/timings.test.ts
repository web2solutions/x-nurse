import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'bun:test';
import Timings from './timings.ts';

test('024/T-010 hints retain only real measurements, cold and malformed history disable priority', () => {
  const inventory = ['a.test.ts', 'b.test.tsx'];
  const report = { version: 1, files: { 'a.test.ts': 12, 'b.test.tsx': 45 } };
  const hints = new Timings(inventory);
  expect(hints.priority(report, ['a.test.ts'])).toEqual({ version: 1, files: { 'b.test.tsx': 45 } });
  expect(report.files['a.test.ts']).toBe(12);
  expect(hints.priority(report, [])).toBeUndefined();
  expect(hints.priority(report, inventory)).toBeUndefined();
  expect(hints.priority(report, ['ghost.test.ts'])).toBeUndefined();
  [
    undefined, null, [], {}, { ...report, version: 2 }, { ...report, files: {} },
    ...[-1, Infinity, null, '1', 0.1, 2 ** 40].map((bad) => ({
      ...report, files: { ...report.files, 'a.test.ts': bad },
    })),
    { ...report, files: { 'b.test.tsx': 45 } },
    { ...report, files: { ...report.files, '../test.ts': 0 } },
  ].forEach((bad) => expect(hints.priority(bad, ['a.test.ts'])).toBeUndefined());
});

test('024/AC-011.2 real parallel coverage starts the affected TSX file and exposes failure earlier', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-priority-'));
  const files = Array.from({ length: 20 }, (_, i) => `case-${String(i).padStart(2, '0')}.test.tsx`);
  const hints = new Timings(files);
  const timing = path.join(root, 'real.json');
  const starts = path.join(root, 'starts');
  try {
    writeFileSync(path.join(root, 'value.ts'), 'export default 1;\n');
    files.forEach((file) => {
      const trainingDelay = file === 'case-03.test.tsx';
      writeFileSync(path.join(root, file), `
        import { test, expect } from 'bun:test';
        import { appendFileSync } from 'node:fs';
        import value from './value.ts';
        appendFileSync('starts', '${file} ' + process.env.BUN_TEST_WORKER_ID + '\\n');
        test('${file}', async () => {
          const affected = process.env.AFFECTED_FILE === '${file}';
          const learning = process.env.LEARNING === '1' && ${trainingDelay};
          await Bun.sleep(learning ? 350 : affected ? 5 : 90);
          expect(value).toBe(affected ? Number(process.env.EXPECTED) : 1);
        });
      `);
    });
    const trial = (name: string, args: string[], expected: string, target = '') => {
      writeFileSync(starts, '');
      const child = spawnSync(process.execPath, [
        'test', '--parallel=4', '--isolate', '--timeout=120000', '--coverage',
        '--coverage-reporter=lcov', `--timings=${name}`, ...args,
      ], {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          EXPECTED: expected,
          AFFECTED_FILE: target,
          LEARNING: args.includes('--update-timings') ? '1' : '0',
          FORCE_COLOR: '0',
        },
      });
      expect(child.status).toBe(expected === '1' ? 0 : 1);
      const order = readFileSync(starts, 'utf8').trim().split('\n').map((line) => line.split(' ')[0]);
      expect([...order].sort()).toEqual(files);
      const lines = child.stderr.split('\n').filter((line) => /\((pass|fail)\).*case-/u.test(line));
      const failure = lines.findIndex((line) => line.includes('(fail)') && line.includes(target));
      return {
        failure,
        order,
        start: order.indexOf(target),
        coverage: readFileSync(path.join(root, 'coverage/lcov.info'), 'utf8')
          .split('\n').filter((line) => line.startsWith('SF:')).sort(),
      };
    };
    trial(timing, ['--update-timings'], '1');
    const history: unknown = JSON.parse(readFileSync(timing, 'utf8'));
    if (!Timings.measured(history)) throw new Error('The native training report must contain real costs.');
    expect(Object.keys(history.files).sort()).toEqual(files);
    // 024/T-061: observe the timed control before choosing and freezing the affected file.
    // A nominally short sleep is not a guarantee of a late measured baseline under load.
    const learned = trial(timing, [], '1');
    const target = learned.order.at(-1);
    if (!target) throw new Error('The learned control must include a target.');
    expect(learned.order.indexOf(target)).toBeGreaterThanOrEqual(4);
    expect(history.files[target]).toBeGreaterThan(0);
    const copy = path.join(root, 'priority.json');
    writeFileSync(copy, JSON.stringify(hints.priority(history, [target])));
    const control = trial(timing, [], '2', target);
    // This is a precondition, not a retry: failure never reselects the target or reruns a trial.
    expect(control.start).toBeGreaterThanOrEqual(4);
    const priority = trial(copy, [], '2', target);
    expect(priority.start).toBeLessThan(control.start);
    expect(priority.failure).toBeGreaterThanOrEqual(0);
    expect(priority.failure).toBeLessThan(control.failure);
    expect(priority.coverage.length).toBeGreaterThan(0);
    expect(priority.coverage).toEqual(control.coverage);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
