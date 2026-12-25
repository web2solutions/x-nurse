import { spawnSync } from 'node:child_process';
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'bun:test';

it('010/AC-006.2 T-361b launches both ZAP application hosts with the pinned Bun', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'zap Bun host '));
  try {
    const place = (file: string) => {
      const target = path.join(root, file);
      mkdirSync(path.dirname(target), { recursive: true });
      return target;
    };
    ['.bun-version', 'tools/tooling/application-runtime.cjs', 'tools/tooling/optional-env.mjs']
      .forEach((file) => copyFileSync(file, place(file)));
    ['apps/api/src/serve.ts', 'apps/site/node_modules/next/dist/bin/next'].forEach((file) => {
      writeFileSync(place(file), `#!/usr/bin/env node
console.log(process.env.XNU_APPLICATION_RUNTIME, process.versions.bun, process.cwd().split('/').pop());
`, { mode: 0o700 });
    });
    writeFileSync(place('bin/node'), '#!/bin/sh\nexit 127\n', { mode: 0o700 });
    // Exercise the real launch commands synchronously, without opening ports or starting ZAP.
    const script = readFileSync('.circleci/zap-baseline.sh', 'utf8');
    const dispatch = script.indexOf('\ncase "${1:?subcommand');
    expect(dispatch).toBeGreaterThan(0);
    const entry = place('.circleci/zap-baseline.sh');
    writeFileSync(entry, `${script.slice(0, dispatch)}
      require_env() { :; }
      wait_http() { :; }
      background() {
        case "$1" in api|site) shift; "$@" ;; esac
      }
      serve
    `);
    const result = spawnSync('bash', [entry], {
      encoding: 'utf8',
      env: {
        PATH: [path.join(root, 'bin'), path.dirname(process.execPath), '/usr/bin', '/bin'].join(':'),
        NODE_OPTIONS: '--require=missing-guard',
        XNU_TOOLING_RUNTIME: 'required',
      },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim().split('\n')).toEqual([`bun ${Bun.version} api`, `bun ${Bun.version} site`]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('010/AC-006.2 T-361b keeps the Bun parent alive until the three scans finish', () => {
  ['.circleci/pipeline.yml', '.github/workflows/ci.yml'].forEach((workflow) => {
    expect(readFileSync(workflow, 'utf8')).toContain('bash .circleci/zap-baseline.sh verify');
  });
  const script = readFileSync('.circleci/zap-baseline.sh', 'utf8');
  const dispatch = script.slice(script.indexOf('\ncase "${1:?subcommand'));
  const result = spawnSync('bash', ['-c', `
    serve() { owner=$BASHPID; }
    scan() { [ "$owner" = "$BASHPID" ] && [ "$1" = all ] && exit 17; }
    ${dispatch}`, 'probe', 'verify']);
  expect(result.status).toBe(17);
});
