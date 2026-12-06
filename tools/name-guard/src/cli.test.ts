import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cli.ts');

function run(env: Record<string, string>, ...args: string[]) {
  return spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', ...env },
  });
}

describe('name-guard CLI (XNU-1)', () => {
  it('fails closed without a blocked-name list', () => {
    const result = run({ HOME: '/nonexistent', NAME_GUARD_FILE: '/nonexistent/list' }, 'staged');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('no blocked-name list');
  });

  it('runs a mode with the list from the CI secret', () => {
    const result = run({ NAME_GUARD_PATTERNS: 'zebratrail' }, 'other');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('usage');
  });
});
