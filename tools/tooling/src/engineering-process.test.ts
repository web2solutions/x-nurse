import {
  copyFileSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync,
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
    const environment = execution.applicationEnvironment('node');
    expect(environment.NODE_OPTIONS).toBe('--trace-warnings  --max-old-space-size=2048');
    expect(environment.XNU_TOOLING_RUNTIME).toBe('');
    expect(environment.XNU_APPLICATION_RUNTIME).toBe('node');
    expect(environment.KEEP).toBe('yes');
    expect(original.XNU_TOOLING_RUNTIME).toBe('required');
  });

  it('refuses an explicitly configured Bun executable as the production Node host', () => {
    const environment = { XNU_NODE_EXECUTABLE: process.execPath };
    const execution = new EngineeringProcess(process.cwd(), environment, process.execPath);
    expect(() => execution.nodeExecutable()).toThrow('Node executable');
  });

  it('010/AC-006.1 starts real Node after a browser launcher overlays application env onto guarded parent env', () => {
    const node = new EngineeringProcess().nodeExecutable();
    const parent = {
      ...process.env,
      XNU_NODE_EXECUTABLE: node,
      XNU_TOOLING_RUNTIME: 'required',
      NODE_OPTIONS: `--require="${path.resolve('tools/toolchain/runtime.cjs')}"`,
    };
    const launch = new EngineeringProcess(process.cwd(), parent).api(parent);
    // Playwright's web-server launcher inherits the parent before applying these overrides.
    const result = spawnSync(node, [
      '--require', path.resolve('tools/tooling/application-runtime.cjs'),
      '-e', 'console.log(JSON.stringify({ runtime: process.versions.bun ?? "node", marker: process.env.XNU_TOOLING_RUNTIME }));',
    ], { env: { ...parent, ...launch.env }, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ runtime: 'node', marker: '' });
    expect(launch.env.NODE_OPTIONS).toBe('');
    expect(parent.XNU_TOOLING_RUNTIME).toBe('required');
    expect(parent.NODE_OPTIONS).toContain('runtime.cjs');
  });

  it('uses the API workspace and explicit Node host, never a Bun shim', () => {
    const root = temporary();
    const bin = path.join(root, 'node');
    writeFileSync(bin, '', { mode: 0o700 });
    const execution = new EngineeringProcess(root, { XNU_NODE_EXECUTABLE: bin }, process.execPath);
    const launch = execution.api({ XNU_NODE_EXECUTABLE: bin });
    expect(launch.command).toStartWith(`'${realpathSync(bin)}'`);
    expect(launch.command).toContain('--experimental-strip-types');
    expect(launch.cwd).toBe(path.join(root, 'apps/api'));
    expect(launch.env.XNU_APPLICATION_RUNTIME).toBe('node');
  });

  it('uses Bun for the API development smoke and workspace-local Next and Vite binaries', () => {
    const root = '/project';
    const execution = new EngineeringProcess(root, { E2E_APPLICATION_RUNTIME: 'bun' }, process.execPath);
    expect(execution.api({}).command).toContain('--no-env-file');
    expect(execution.site({}, 'start', 3140).command).toContain('/apps/site/node_modules/next/dist/bin/next');
    expect(execution.vite('web', {}, 5216).command).toContain('/apps/web/node_modules/vite/bin/vite.js');
    expect(() => execution.vite('../outside', {}, 5216)).toThrow('Unknown Vite workspace');
  });

  it('runs the actual Node host without Bun on its PATH and preserves native tools and the runner environment', () => {
    const root = temporary();
    const native = path.join(root, 'native-bin');
    const shim = path.join(root, 'bun-shim');
    const evidence = path.join(root, 'node-runtime.jsonl');
    mkdirSync(native);
    mkdirSync(shim);
    symlinkSync(process.execPath, path.join(shim, 'node'));
    writeFileSync(path.join(native, 'xnu-native-sentinel'), '#!/bin/sh\nprintf "native works"\n', { mode: 0o700 });
    const node = new EngineeringProcess().nodeExecutable();
    const bunDirectory = path.dirname(process.execPath);
    const originalPath = [shim, bunDirectory, path.dirname(node), native].join(path.delimiter);
    // CircleCI runs the suite under a TTY, so workers export FORCE_COLOR and a child
    // Node colors primitive console.log output; the probe prints an explicit string.
    const original = {
      ...process.env, PATH: originalPath, XNU_NODE_EXECUTABLE: node, FORCE_COLOR: '1',
    };
    const execution = new EngineeringProcess(process.cwd(), original, process.execPath);
    const environment = execution.applicationEnvironment('node', {
      ...original, XNU_TOOLING_ATTESTATION_FILE: evidence,
    });
    const result = spawnSync(node, ['--require', path.resolve('tools/tooling/application-runtime.cjs'), '-e', [
      'const { spawnSync } = require("node:child_process");',
      'const bun = spawnSync("bun", ["--version"]);',
      'const native = spawnSync("xnu-native-sentinel", [], { encoding: "utf8" });',
      'const child = spawnSync("node", ["-e", "console.log(String(Boolean(process.versions.bun)))"], { encoding: "utf8" });',
      'console.log(JSON.stringify({ bunError: bun.error?.code, native: native.stdout, node: process.execPath, childBun: child.stdout.trim() }));',
    ].join('\n')], { env: environment, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout), result.stdout).toEqual({
      bunError: 'ENOENT', native: 'native works', node, childBun: 'false',
    });
    expect(JSON.parse(readFileSync(evidence, 'utf8')).applicationRuntime).toBe('node');
    expect(original.PATH).toBe(originalPath);
    expect(execution.applicationEnvironment('bun', original).PATH).toBe(originalPath);
  });

  it('refuses a Node application environment that still exposes Bun before application code executes', () => {
    const node = new EngineeringProcess().nodeExecutable();
    const result = spawnSync(node, ['--require', path.resolve('tools/tooling/application-runtime.cjs'), '-e', 'process.stdout.write("must not run")'], {
      env: {
        ...process.env,
        NODE_OPTIONS: '',
        XNU_TOOLING_RUNTIME: '',
        XNU_APPLICATION_RUNTIME: 'node',
        PATH: [path.dirname(process.execPath), path.dirname(node)].join(path.delimiter),
      },
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Node application PATH must not expose Bun');
  });

  it('refuses a Bun node shim even when no bun command is on the Node host PATH', () => {
    const root = temporary();
    symlinkSync(process.execPath, path.join(root, 'node'));
    const node = new EngineeringProcess().nodeExecutable();
    const result = spawnSync(node, ['--require', path.resolve('tools/tooling/application-runtime.cjs'), '-e', 'process.stdout.write("must not run")'], {
      env: {
        ...process.env, NODE_OPTIONS: '', XNU_TOOLING_RUNTIME: '', XNU_APPLICATION_RUNTIME: 'node', PATH: root,
      },
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Node application PATH must not expose Bun');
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
    expect(wrong.stderr).toContain('Application requires node');
  });
});
