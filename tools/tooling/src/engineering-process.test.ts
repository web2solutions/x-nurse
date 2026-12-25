import {
  copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import EngineeringProcess from '../engineering-process.mjs';
import OptionalEnvLoader from '../optional-env.mjs';

const directories: string[] = [];
const temporary = () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'xnu tooling '));
  directories.push(directory);
  return directory;
};
afterEach(() => {
  directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true }));
});

describe('010/AC-002.1 tooling launches and production application boundary', () => {
  it('loads optional files without overriding an existing environment value', () => {
    const file = path.join(temporary(), 'optional.env');
    writeFileSync(file, 'VALUE=from_file\n');
    const loaded: string[] = [];
    const loader = new OptionalEnvLoader({ loadEnvFile: (name: string) => loaded.push(name) });
    loader.load(`${file}.missing`);
    loader.load(file);
    expect(loaded).toEqual([file]);
  });

  it('preserves explicit parent values with the actual Bun environment parser', () => {
    const root = temporary();
    const file = path.join(root, 'values.env');
    writeFileSync(file, 'XNU_PARENT_VALUE=file value\nXNU_FILE_VALUE=hello world\n');
    const result = spawnSync(
      process.execPath,
      ['--no-env-file', '-e',
        `import Loader from ${JSON.stringify(path.resolve('tools/tooling/optional-env.mjs'))}; new Loader().load(${JSON.stringify(file)}); console.log(process.env.XNU_PARENT_VALUE, process.env.XNU_FILE_VALUE);`],
      { env: { ...process.env, XNU_PARENT_VALUE: 'parent' }, encoding: 'utf8' },
    );
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('parent hello world');
  });

  it('guards the actual seed workspace test command and refuses a mismatched pin before tests execute', () => {
    const root = temporary();
    const seed = path.join(root, 'tools/seed');
    const evidence = path.join(root, 'runtime.jsonl');
    const executed = path.join(root, 'test-executed');
    mkdirSync(path.join(seed, 'src'), { recursive: true });
    mkdirSync(path.join(root, 'tools/toolchain'), { recursive: true });
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({ workspaces: ['tools/*'] }));
    copyFileSync(path.resolve('tools/seed/package.json'), path.join(seed, 'package.json'));
    copyFileSync(path.resolve('tools/toolchain/runtime.cjs'), path.join(root, 'tools/toolchain/runtime.cjs'));
    writeFileSync(path.join(root, '.bun-version'), `${process.versions.bun}\n`);
    writeFileSync(path.join(seed, 'src/runtime.test.ts'), [
      'import { test, expect } from "bun:test";',
      'import { writeFileSync } from "node:fs";',
      'test("workspace test ran", () => {',
      `  expect(process.versions.bun).toBe(${JSON.stringify(process.versions.bun)});`,
      `  writeFileSync(${JSON.stringify(executed)}, "ran");`,
      '});',
    ].join('\n'));
    const environment = {
      ...process.env,
      PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ''}`,
      XNU_TOOLING_ATTESTATION_FILE: evidence,
    };
    const run = () => spawnSync(process.execPath, ['run', '--filter', '@x-nurse/seed', 'test'], {
      cwd: root, env: environment, encoding: 'utf8',
    });
    const passing = run();
    expect(passing.status, `${passing.stdout}\n${passing.stderr}`).toBe(0);
    expect(readFileSync(executed, 'utf8')).toBe('ran');
    const records = readFileSync(evidence, 'utf8').trim().split('\n')
      .map((line) => JSON.parse(line) as { executable: string; bunVersion: string });
    expect(records.some((record) => record.executable === process.execPath
      && record.bunVersion === process.versions.bun)).toBe(true);
    rmSync(executed);
    rmSync(evidence);
    writeFileSync(path.join(root, '.bun-version'), '0.0.0\n');
    const rejected = run();
    expect(rejected.status).not.toBe(0);
    expect(`${rejected.stdout}\n${rejected.stderr}`).toContain('Engineering commands require Bun 0.0.0');
    expect(() => readFileSync(executed, 'utf8')).toThrow();
    expect(() => readFileSync(evidence, 'utf8')).toThrow();
  });

  it('quotes spaces and shell metacharacters in a command without executing substitutions', () => {
    const execution = new EngineeringProcess('/project with spaces', process.env, process.execPath);
    const command = execution.command(['argument with spaces', "quote'$(false)"]);
    expect(command).toContain("'argument with spaces'");
    expect(command).toContain("'quote'\\''$(false)'");
  });

  it('removes only the injected Node tripwire from application env and preserves caller options', () => {
    const root = '/project with spaces';
    const token = `--require="${root}/tools/toolchain/runtime.cjs"`;
    const original = { NODE_OPTIONS: `--trace-warnings ${token} --max-old-space-size=2048`, XNU_TOOLING_RUNTIME: 'required', KEEP: 'yes' };
    const execution = new EngineeringProcess(root, original, process.execPath);
    const environment = execution.applicationEnvironment('bun');
    expect(environment.NODE_OPTIONS).toBe('--trace-warnings  --max-old-space-size=2048');
    expect(environment.XNU_TOOLING_RUNTIME).toBe('');
    expect(environment.XNU_APPLICATION_RUNTIME).toBe('bun');
    expect(environment.KEEP).toBe('yes');
    expect(original.XNU_TOOLING_RUNTIME).toBe('required');
  });

  it('010/AC-006.1 T-361a fails closed when the launcher requests any other runtime', () => {
    ['node', 'deno', ''].forEach((value) => {
      const environment = { E2E_APPLICATION_RUNTIME: value };
      const execution = new EngineeringProcess(process.cwd(), environment);
      expect(() => execution.api({})).toThrow('E2E_APPLICATION_RUNTIME must be bun');
      expect(() => execution.site({}, 'start', 3100)).toThrow('E2E_APPLICATION_RUNTIME must be bun');
      expect(() => new EngineeringProcess().api(environment)).toThrow('E2E_APPLICATION_RUNTIME must be bun');
    });
  });

  it('010/AC-006.1 starts Bun with an isolated application environment over the guarded parent', () => {
    const parent = {
      ...process.env,
      PATH: temporary(),
      XNU_TOOLING_RUNTIME: 'required',
      NODE_OPTIONS: `--require="${path.resolve('tools/toolchain/runtime.cjs')}"`,
    };
    const launch = new EngineeringProcess(process.cwd(), parent).api(parent);
    const result = spawnSync(process.execPath, [
      '--no-env-file', '--preload', path.resolve('tools/tooling/application-runtime.cjs'),
      '-e', 'console.log(JSON.stringify({ runtime: process.versions.bun, marker: process.env.XNU_TOOLING_RUNTIME }));',
    ], { env: { ...parent, ...launch.env }, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ runtime: process.versions.bun, marker: '' });
    expect(launch.env.NODE_OPTIONS).toBe('');
    expect(parent.XNU_TOOLING_RUNTIME).toBe('required');
    expect(parent.NODE_OPTIONS).toContain('runtime.cjs');
  });

  it('010/AC-006.1 defaults API and Next production to an absolute Bun executable without Node on PATH', () => {
    const root = temporary();
    const execution = new EngineeringProcess(root, { PATH: root });
    const api = execution.api({});
    const site = execution.site({}, 'start', 3140);
    [api, site].forEach((launch) => {
      expect(launch.command).toStartWith(`'${process.execPath}'`);
      expect(launch.command).toContain('--preload');
      expect(launch.command).toContain('/tools/tooling/application-runtime.cjs');
      expect(launch.env.XNU_APPLICATION_RUNTIME).toBe('bun');
    });
    expect(api.command).toContain('/tools/tooling/optional-env.mjs');
    expect(api.command).toContain('/apps/api/src/serve.ts');
    expect(api.cwd).toBe(path.join(root, 'apps/api'));
    expect(site.command).toContain('/apps/site/node_modules/next/dist/bin/next');
    expect(site.command).toContain("'start'");
    expect(site.cwd).toBe(path.join(root, 'apps/site'));
  });

  it('uses Bun for the API development smoke and workspace-local Next and Vite binaries', () => {
    const root = '/project';
    const execution = new EngineeringProcess(root, { E2E_APPLICATION_RUNTIME: 'bun' }, process.execPath);
    expect(execution.api({}).command).toContain('--no-env-file');
    expect(execution.site({}, 'start', 3140).command).toContain('/apps/site/node_modules/next/dist/bin/next');
    expect(execution.vite('web', {}, 5216).command).toContain('/apps/web/node_modules/vite/bin/vite.js');
    expect(() => execution.vite('../outside', {}, 5216)).toThrow('Unknown Vite workspace');
  });

  it('010/AC-006.1 executes Next with the pinned runtime, native tools and no Node', () => {
    const native = temporary();
    const evidence = path.join(native, 'runtime.jsonl');
    writeFileSync(path.join(native, 'xnu-native-sentinel'), '#!/bin/sh\nprintf "native works"\n', { mode: 0o700 });
    const original = { PATH: native, XNU_TOOLING_ATTESTATION_FILE: evidence };
    const launch = new EngineeringProcess().site(original, 'start', 3140);
    const version = launch.command.replace(/'start'.*$/u, "'--version'");
    const result = spawnSync('/bin/sh', ['-c', version], {
      env: launch.env, cwd: launch.cwd, encoding: 'utf8',
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Next.js');
    expect(JSON.parse(readFileSync(evidence, 'utf8'))).toMatchObject({
      applicationRuntime: 'bun', bunVersion: process.versions.bun, executable: process.execPath,
    });
    expect(spawnSync('xnu-native-sentinel', [], { env: launch.env, encoding: 'utf8' }).stdout).toBe('native works');
    expect(launch.env.PATH).toBe(original.PATH);
  });

  it('010/AC-006.2 rejects a stale pin before entry or runtime attestation', () => {
    const root = temporary();
    const guard = path.join(root, 'tools/tooling/application-runtime.cjs');
    const evidence = path.join(root, 'runtime.jsonl');
    mkdirSync(path.dirname(guard), { recursive: true });
    copyFileSync(path.resolve('tools/tooling/application-runtime.cjs'), guard);
    writeFileSync(path.join(root, '.bun-version'), '0.0.0\n');
    const result = spawnSync(process.execPath, ['--no-env-file', '--preload', guard, '-e', 'console.log("entered")'], {
      env: { XNU_APPLICATION_RUNTIME: 'bun', XNU_TOOLING_ATTESTATION_FILE: evidence }, encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Application requires Bun 0.0.0');
    expect(result.stdout).toBe('');
    expect(() => readFileSync(evidence, 'utf8')).toThrow();
  });

  it('propagates a real child exit status and records a validated application engine', () => {
    const root = temporary();
    mkdirSync(path.join(root, 'tools/toolchain'), { recursive: true });
    writeFileSync(path.join(root, 'tools/toolchain/runtime.cjs'), '');
    const execution = new EngineeringProcess(root, process.env, process.execPath);
    expect(execution.run(['-e', 'process.exit(7)'], process.env, 'pipe').status).toBe(7);
    const report = path.join(root, 'runtime.jsonl');
    const result = spawnSync(process.execPath, ['--no-env-file', '--preload', path.resolve('tools/tooling/application-runtime.cjs'), '-e', 'void 0;'], {
      env: { ...process.env, XNU_APPLICATION_RUNTIME: 'bun', XNU_TOOLING_ATTESTATION_FILE: report }, encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(report, 'utf8')).applicationRuntime).toBe('bun');
    const wrong = spawnSync(process.execPath, ['--no-env-file', '--preload', path.resolve('tools/tooling/application-runtime.cjs'), '-e', 'void 0;'], {
      env: { ...process.env, XNU_APPLICATION_RUNTIME: 'node' }, encoding: 'utf8',
    });
    expect(wrong.status).not.toBe(0);
    expect(wrong.stderr).toContain('Application requires Bun');
  });
});

it('010/AC-006.2 T-361a both actual start scripts reject a different pin before opening ports', () => {
  const root = temporary();
  mkdirSync(path.join(root, 'tools/tooling'), { recursive: true });
  ['application-runtime.cjs', 'optional-env.mjs'].forEach((file) => {
    copyFileSync(path.resolve('tools/tooling', file), path.join(root, 'tools/tooling', file));
  });
  ([['api', 'src/serve.ts'], ['site', 'node_modules/next/dist/bin/next']] as const).forEach(([app, file]) => {
    const cwd = path.join(root, 'apps', app);
    mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    copyFileSync(path.resolve('apps', app, 'package.json'), path.join(cwd, 'package.json'));
    writeFileSync(path.join(cwd, file), "console.log('started');");
    const launch = () => spawnSync(process.execPath, ['run', 'start'], {
      cwd, encoding: 'utf8', env: { PATH: path.dirname(process.execPath) }, timeout: 5000,
    });
    writeFileSync(path.join(root, '.bun-version'), '0.0.0');
    const wrong = launch();
    expect(wrong.status).not.toBe(0);
    expect(wrong.stderr).toContain('Application requires Bun 0.0.0');
    expect(wrong.stdout).not.toContain('started');
    writeFileSync(path.join(root, '.bun-version'), Bun.version);
    const correct = launch();
    expect(correct.status, correct.stderr).toBe(0);
    expect(correct.stdout.trim()).toBe('started');
  });
});

it('010/AC-006.1 T-361a 008/AC-015.4 only the isolated clock receives the Bun preload', () => {
  const tooling = new EngineeringProcess();
  const at = '2026-12-24T02:30:00.000Z';
  const frozen = tooling.api({}, at);
  expect(frozen.command).toContain(`'--preload' '${path.resolve('e2e/frozen-clock.mjs')}'`);
  expect(frozen.env.E2E_FROZEN_NOW).toBe(at);
  expect(frozen.env.NODE_OPTIONS).not.toContain('--import');
  expect(tooling.api({ E2E_FROZEN_NOW: at }).command).not.toContain('frozen-clock');
});
