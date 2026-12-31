import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'bun:test';

it('010/AC-007.3 T-361c imports only timing metadata from successful dev pushes', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'actions-timings-'));
  try {
    const file = path.join(dir, '.cache/xnu-bun-timings-v1/last.json');
    const revision = '1'.repeat(40);
    const json = JSON.stringify({ revision, report: { version: 1, files: { 'a.test.ts': 1 } } });
    writeFileSync(path.join(dir, 'last.json'), json);
    expect(spawnSync('zip', ['-q', 'valid.zip', 'last.json'], { cwd: dir }).status).toBe(0);
    const script = `#!/bin/bash
case "$2" in
  */workflows/ci.yml/runs*) printf '%s' "$RUNS" ;;
  */runs/13/artifacts*) printf '{"artifacts":[]}' ;;
  */runs/12/artifacts*) printf '%s' "$RECORDS" ;;
  */artifacts/45/zip) cat "$HOME/valid.zip" ;;
  *) exit 1 ;;
esac`;
    writeFileSync(path.join(dir, 'gh'), script, { mode: 0o700 });
    const run = {
      id: 12,
      conclusion: 'success',
      head_branch: 'dev',
      head_sha: revision,
      event: 'push',
      head_repository: { full_name: 'org/repo' },
    };
    const artifact = {
      id: 45, name: 'bun-timings-dev', expired: false, size_in_bytes: 200,
    };
    const restore = (changes = {}, record = {}, env = {}) => {
      const result = spawnSync('bash', ['.circleci/restore-timings.sh'], {
        env: {
          PATH: `${dir}:${process.env.PATH}`,
          HOME: dir,
          GITHUB_ACTIONS: 'true',
          GH_TOKEN: 'test-only',
          GITHUB_REPOSITORY: 'org/repo',
          GITHUB_REF_NAME: 'topic',
          RUNS: JSON.stringify({ workflow_runs: [{ ...run, ...changes }] }),
          RECORDS: JSON.stringify({ artifacts: [{ ...artifact, ...record }] }),
          ...env,
        },
      });
      expect(result.status).toBe(0);
      return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    };
    expect(restore({ head_branch: 'feature' })).toBeUndefined();
    expect(restore({ conclusion: 'failure' })).toBeUndefined();
    expect(restore({ head_repository: { full_name: 'fork/repo' } })).toBeUndefined();
    expect(restore({ head_sha: '2'.repeat(40) })).toBeUndefined();
    expect(restore({}, { expired: true })).toBeUndefined();
    expect(restore({}, { size_in_bytes: 9000000 })).toBeUndefined();
    expect(restore({}, {}, { GH_TOKEN: '' })).toBeUndefined();
    expect(restore({}, {}, { RECORDS: 'broken' })).toBeUndefined();
    // 026/FR-015: the newest run reused a proof and measured nothing.
    expect(restore({}, {}, { RUNS: JSON.stringify({ workflow_runs: [{ ...run, id: 13, head_sha: '3'.repeat(40) }] }) }))
      .toBeUndefined();
    expect(restore({}, {}, { RUNS: JSON.stringify({ workflow_runs: [{ ...run, id: 13, head_sha: '3'.repeat(40) }, run] }) }))
      .toBe(json);
    rmSync(file);
    expect(restore()).toBe(json);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
