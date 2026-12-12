import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EngineeringProcess from '../../tooling/engineering-process.mjs';

describe('010/AC-002.1, AC-002.2: tooling runtime guard and production exemption', () => {
  let root: string;
  let preload: string;
  const source = fileURLToPath(new URL('../runtime.cjs', import.meta.url));

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), 'xnu runtime guard '));
    preload = path.join(root, 'tools/toolchain/runtime.cjs');
    mkdirSync(path.dirname(preload), { recursive: true });
    copyFileSync(source, preload);
    writeFileSync(path.join(root, '.bun-version'), `${process.versions.bun}\n`);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('accepts actual Bun, including a preload path with spaces, and writes safe engine evidence', () => {
    const evidence = path.join(root, 'runtime.jsonl');
    const result = spawnSync(process.execPath, ['--preload', preload, '-e', 'process.stdout.write("tool ran")'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_OPTIONS: `--require="${preload}"`,
        XNU_TOOLING_RUNTIME: 'required',
        XNU_TOOLING_ATTESTATION_FILE: evidence,
      },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('tool ran');
    const trace = JSON.parse(readFileSync(evidence, 'utf8')) as Record<string, unknown>;
    expect(trace.bunVersion).toBe(process.versions.bun);
    expect(trace.executable).toBe(process.execPath);
    expect(trace).not.toHaveProperty('env');
    expect(trace).not.toHaveProperty('argv');
  });

  it('rejects a Node fallback before tool code executes', () => {
    const result = spawnSync(new EngineeringProcess().nodeExecutable(), ['-e', 'process.stdout.write("must not run")'], {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: `--require="${preload}"`, XNU_TOOLING_RUNTIME: 'required' },
    });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Engineering commands require Bun');
  });

  it('guards a real Node child of a manual Bun preload without sourcing the engineering shell', () => {
    const node = new EngineeringProcess().nodeExecutable();
    const result = spawnSync(process.execPath, ['--no-env-file', '--preload', preload, '-e', [
      'const { spawnSync } = require("node:child_process");',
      `const child = spawnSync(${JSON.stringify(node)}, ["-e", "process.stdout.write('must not run')"], { env: process.env, encoding: "utf8" });`,
      'console.log(JSON.stringify({ status: child.status, stdout: child.stdout, stderr: child.stderr, options: process.env.NODE_OPTIONS, marker: process.env.XNU_TOOLING_RUNTIME }));',
    ].join('\n')], {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: '--trace-warnings', XNU_TOOLING_RUNTIME: '' },
    });
    expect(result.status, result.stderr).toBe(0);
    const observed = JSON.parse(result.stdout) as {
      status: number; stdout: string; stderr: string; options: string; marker: string;
    };
    expect(observed.status).not.toBe(0);
    expect(observed.stdout).toBe('');
    expect(observed.stderr).toContain('Engineering commands require Bun');
    expect(observed.options).toBe(`--trace-warnings --require="${realpathSync(preload)}"`);
    expect(observed.marker).toBe('required');
  });

  it('keeps manual preload inheritance idempotent when the guard is evaluated twice', () => {
    const options = `--trace-warnings --require="${preload}"`;
    const result = spawnSync(process.execPath, ['--no-env-file', '--preload', preload, '-e', [
      'const { readFileSync } = require("node:fs");',
      'const { runInNewContext } = require("node:vm");',
      'const initial = process.env.NODE_OPTIONS;',
      `runInNewContext(readFileSync(${JSON.stringify(preload)}, "utf8"), { require, __dirname: ${JSON.stringify(path.dirname(preload))}, __filename: ${JSON.stringify(preload)}, process });`,
      'console.log(JSON.stringify({ initial, final: process.env.NODE_OPTIONS, marker: process.env.XNU_TOOLING_RUNTIME }));',
    ].join('\n')], {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: options, XNU_TOOLING_RUNTIME: '' },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      initial: options,
      final: options,
      marker: 'required',
    });
  });

  it('still launches the real Node production host after a manual Bun preload', () => {
    const node = new EngineeringProcess().nodeExecutable();
    const helper = fileURLToPath(new URL('../../tooling/engineering-process.mjs', import.meta.url));
    const applicationGuard = fileURLToPath(new URL('../../tooling/application-runtime.cjs', import.meta.url));
    const caller = path.join(root, 'caller.cjs');
    writeFileSync(caller, 'process.env.XNU_CALLER_PRELOAD = "kept";');
    const options = `--trace-warnings --require="${caller}"`;
    const result = spawnSync(process.execPath, ['--no-env-file', '--preload', preload, '-e', [
      `import Engine from ${JSON.stringify(helper)};`,
      'import { spawnSync } from "node:child_process";',
      `const environment = new Engine(${JSON.stringify(root)}).applicationEnvironment("node");`,
      `const child = spawnSync(${JSON.stringify(node)}, ["--require", ${JSON.stringify(applicationGuard)}, "-e", "process.stdout.write('production ran ' + process.env.XNU_CALLER_PRELOAD)"], { env: environment, encoding: "utf8" });`,
      'console.log(JSON.stringify({ status: child.status, stdout: child.stdout, stderr: child.stderr, options: environment.NODE_OPTIONS, marker: environment.XNU_TOOLING_RUNTIME }));',
    ].join('\n')], {
      encoding: 'utf8',
      env: {
        ...process.env, NODE_OPTIONS: options, XNU_TOOLING_RUNTIME: '', XNU_NODE_EXECUTABLE: node,
      },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      status: 0, stdout: 'production ran kept', stderr: '', options, marker: '',
    });
  });

  it('rejects a mismatched Bun pin', () => {
    writeFileSync(path.join(root, '.bun-version'), '0.0.0\n');
    const result = spawnSync(process.execPath, ['--preload', preload, '-e', 'process.stdout.write("must not run")'], {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: `--require="${preload}"`, XNU_TOOLING_RUNTIME: 'required' },
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Bun 0.0.0');
  });

  it('validates Bun preloads even without the engineering marker', () => {
    writeFileSync(path.join(root, '.bun-version'), '0.0.0\n');
    const result = spawnSync(process.execPath, ['--preload', preload, '-e', 'process.stdout.write("must not run")'], {
      encoding: 'utf8',
      env: { ...process.env, XNU_TOOLING_RUNTIME: '', NODE_OPTIONS: '' },
    });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Bun 0.0.0');
  });

  it('does not require Bun for an explicitly exempt Node application host', () => {
    const result = spawnSync(new EngineeringProcess().nodeExecutable(), ['-e', 'process.stdout.write("production ran")'], {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: `--require="${preload}"`, XNU_TOOLING_RUNTIME: '' },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('production ran');
  });

  it('preserves existing Node options and adds its own shell preload only once', () => {
    const environment = fileURLToPath(new URL('../environment.sh', import.meta.url));
    const result = spawnSync('sh', ['-c', '. "$1" && . "$1" && printf "%s\\n%s\\n%s" "$NODE_OPTIONS" "$XNU_TOOLING_RUNTIME" "$XNU_NODE_EXECUTABLE"', 'sh', environment], {
      cwd: fileURLToPath(new URL('../../../', import.meta.url)),
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: '--trace-warnings' },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('--trace-warnings');
    expect(result.stdout.split('--require=').length).toBe(2);
    expect(result.stdout).toContain('\nrequired');
    expect(result.stdout.split('\n')[2]).toMatch(/\/node$/u);
  });

  it('preserves a caller-selected absolute Node application executable', () => {
    const environment = fileURLToPath(new URL('../environment.sh', import.meta.url));
    const result = spawnSync('sh', ['-c', '. "$1" && printf "%s" "$XNU_NODE_EXECUTABLE"', 'sh', environment], {
      cwd: fileURLToPath(new URL('../../../', import.meta.url)),
      encoding: 'utf8',
      env: { ...process.env, XNU_NODE_EXECUTABLE: '/test selected/node' },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('/test selected/node');
  });
});
