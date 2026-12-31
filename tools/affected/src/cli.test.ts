import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'bun:test';
import TestCommand from './cli.ts';

test('024/AC-011.2 cold full coverage checks LCOV and never retries a failure', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-full-'));
  try {
    const folder = path.join(root, 'packages/example/src');
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'value.ts'), 'export default 1;\n');
    const example = path.join(folder, 'value.test.ts');
    const testSource = `
      import { appendFileSync } from 'node:fs';
      import { test, expect } from 'bun:test';
      import value from './value.ts';
      test('reads the value', () => {
        appendFileSync('ran', 'once');
        expect(value).toBe(1);
      });
    `;
    writeFileSync(example, testSource);
    // 026/FR-014: the coverage of a person leaves the seed tests out too.
    mkdirSync(path.join(root, 'tools/seed/src'), { recursive: true });
    writeFileSync(path.join(root, 'tools/seed/src/seed.test.ts'), `
      import { test } from 'bun:test';
      test('fails', () => { throw new Error('a seed test ran'); });
    `);
    const command = new TestCommand(root, {}, 'ignore');
    expect(command.execute('coverage')).toBe(0);
    expect(command.execute('local')).toBe(1);
    rmSync(path.join(root, 'tools/seed'), { recursive: true });
    const ci = new TestCommand(root, { XNU_CI: 'true' }, 'ignore');
    expect(ci.execute('coverage')).toBe(0);
    writeFileSync(example, testSource.replace('toBe(1)', 'toBe(2)'));
    expect(command.execute('coverage')).toBe(1);
    expect(readFileSync(path.join(root, 'ran'), 'utf8')).toBe('onceonceonceonce');
    writeFileSync(example, testSource);
    writeFileSync(path.join(folder, 'omitted.ts'), 'export default 2;\n');
    expect(() => command.execute('coverage')).toThrow('omits executable source');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
