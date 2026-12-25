import { spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {
  afterEach, expect, it,
} from 'bun:test';

const installer = fileURLToPath(new URL('../install.mjs', import.meta.url));
const guard = fileURLToPath(new URL('../runtime.cjs', import.meta.url));
const directories: string[] = [];

type LifecycleRecord = {
  executable: string;
  bunVersion: string;
  nodeExecutable?: string;
  pid: number;
  shim: string;
  directoryMode: number;
};

class InstallFixture {
  readonly root = mkdtempSync(path.join(tmpdir(), "xnu installer's fixture "));

  readonly report = path.join(this.root, 'lifecycle.jsonl');

  readonly environment: Record<string, string | undefined> = {
    ...process.env,
    XNU_LIFECYCLE_REPORT: this.report,
    XNU_TOOLING_ATTESTATION_FILE: path.join(this.root, 'runtime.jsonl'),
  };

  constructor(extra = '') {
    directories.push(this.root);
    mkdirSync(path.join(this.root, 'tools/toolchain'), { recursive: true });
    copyFileSync(guard, path.join(this.root, 'tools/toolchain/runtime.cjs'));
    writeFileSync(path.join(this.root, '.bun-version'), `${process.versions.bun}\n`);
    mkdirSync(path.join(this.root, 'dependency'));
    writeFileSync(path.join(this.root, 'package.json'), JSON.stringify({
      name: 'frozen-install-root',
      private: true,
      dependencies: { argon2: 'file:./dependency' },
      trustedDependencies: ['argon2'],
    }));
    writeFileSync(path.join(this.root, 'dependency/package.json'), JSON.stringify({
      name: 'argon2', version: '1.0.0', scripts: { install: 'node install.cjs' },
    }));
    writeFileSync(path.join(this.root, 'dependency/install.cjs'), `
const fs = require('node:fs');
const shim = process.env.PATH.split(require('node:path').delimiter).find(value => value.includes('xnu-bun-install-'));
fs.appendFileSync(process.env.XNU_LIFECYCLE_REPORT, JSON.stringify({
  executable: process.execPath, bunVersion: process.versions.bun,
  nodeExecutable: process.env.XNU_NODE_EXECUTABLE, pid: process.pid,
  shim, directoryMode: fs.statSync(shim).mode & 0o777,
}) + '\\n');
${extra}
`);
    const locked = spawnSync(process.execPath, ['install', '--lockfile-only', '--ignore-scripts'], {
      cwd: this.root, env: this.environment, encoding: 'utf8',
    });
    expect(locked.status).toBe(0);
  }

  run() {
    return spawnSync(process.execPath, ['--no-env-file', installer], {
      cwd: this.root, env: this.environment, encoding: 'utf8',
    });
  }

  records(): LifecycleRecord[] {
    return readFileSync(this.report, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  }
}

afterEach(() => {
  directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true }));
});

it('010/AC-001.1, AC-002.1 runs trusted lifecycle JavaScript with Bun and preserves frozen metadata twice', () => {
  const fixture = new InstallFixture();
  // A colored parent (CircleCI runs bun test under a TTY, so workers export FORCE_COLOR)
  // makes `bun pm untrusted` bold the count; trust validation must still read it.
  fixture.environment.FORCE_COLOR = '1';
  fixture.environment.XNU_NODE_EXECUTABLE = '/should/not/be/inherited';
  const manifest = readFileSync(path.join(fixture.root, 'package.json'));
  const lock = readFileSync(path.join(fixture.root, 'bun.lock'));
  const parentPath = process.env.PATH;
  const first = fixture.run();
  expect(first.status, first.stderr || first.stdout).toBe(0);
  expect(existsSync(path.join(fixture.root, 'node_modules/argon2/package.json'))).toBe(true);
  const [record] = fixture.records();
  expect(record).toMatchObject({ executable: process.execPath, bunVersion: process.versions.bun });
  if (!record) throw new Error('Lifecycle did not execute.');
  expect(record.directoryMode).toBe(0o700);
  expect(record.nodeExecutable).toBeUndefined();
  expect(process.env.PATH).toBe(parentPath);
  expect(existsSync(record.shim)).toBe(false);
  expect(readFileSync(path.join(fixture.root, 'runtime.jsonl'), 'utf8')).toContain(process.execPath);
  const second = fixture.run();
  expect(second.status, second.stderr || second.stdout).toBe(0);
  expect(readFileSync(path.join(fixture.root, 'package.json'))).toEqual(manifest);
  expect(readFileSync(path.join(fixture.root, 'bun.lock'))).toEqual(lock);
});

it('010/AC-001.2 refuses drift and propagates an actual failed lifecycle', () => {
  const fixture = new InstallFixture('process.exit(7);');
  const failed = fixture.run();
  expect(failed.status).toBe(7);
  expect(failed.stderr).toContain('exited with 7');
  const [record] = fixture.records();
  if (!record) throw new Error('Failing lifecycle did not execute.');
  expect(existsSync(record.shim)).toBe(false);
  const manifest = path.join(fixture.root, 'package.json');
  const changed = JSON.parse(readFileSync(manifest, 'utf8')) as { dependencies: Record<string, string> };
  changed.dependencies['missing-fixture'] = 'file:./missing';
  writeFileSync(manifest, JSON.stringify(changed));
  expect(fixture.run().status).not.toBe(0);
});

it('010/AC-001.2 fails closed when a dependency lifecycle lacks explicit trust', () => {
  const fixture = new InstallFixture();
  const manifest = path.join(fixture.root, 'package.json');
  const changed = JSON.parse(readFileSync(manifest, 'utf8')) as { dependencies: Record<string, string> };
  changed.dependencies = { 'runtime-fixture': 'file:./dependency' };
  writeFileSync(manifest, JSON.stringify(changed));
  const dependency = path.join(fixture.root, 'dependency/package.json');
  const untrusted = JSON.parse(readFileSync(dependency, 'utf8')) as { name: string };
  untrusted.name = 'runtime-fixture';
  writeFileSync(dependency, JSON.stringify(untrusted));
  const lock = spawnSync(process.execPath, ['install', '--lockfile-only', '--ignore-scripts'], {
    cwd: fixture.root, env: fixture.environment, encoding: 'utf8',
  });
  expect(lock.status).toBe(0);
  const refused = fixture.run();
  expect(refused.status).toBe(1);
  expect(refused.stderr).toContain('blocked lifecycle');
  expect(existsSync(fixture.report)).toBe(false);
});

it('010/AC-001.2 rejects expanded root trust before any lifecycle can execute', () => {
  const fixture = new InstallFixture();
  const marker = path.join(fixture.root, 'must-not-execute');
  const malicious = path.join(fixture.root, 'unapproved');
  mkdirSync(malicious);
  writeFileSync(path.join(malicious, 'package.json'), JSON.stringify({
    name: 'unapproved-fixture', version: '1.0.0', scripts: { install: 'node install.cjs' },
  }));
  writeFileSync(
    path.join(malicious, 'install.cjs'),
    `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'executed');`,
  );
  const manifest = path.join(fixture.root, 'package.json');
  const changed = JSON.parse(readFileSync(manifest, 'utf8')) as {
    dependencies: Record<string, string>; trustedDependencies: string[];
  };
  changed.dependencies['unapproved-fixture'] = 'file:./unapproved';
  changed.trustedDependencies.push('unapproved-fixture');
  writeFileSync(manifest, JSON.stringify(changed));
  const lock = spawnSync(process.execPath, ['install', '--lockfile-only', '--ignore-scripts'], {
    cwd: fixture.root, env: fixture.environment, encoding: 'utf8',
  });
  expect(lock.status).toBe(0);
  const refused = fixture.run();
  expect(refused.status).toBe(1);
  expect(refused.stderr).toContain('trustedDependencies exactly');
  expect(existsSync(marker)).toBe(false);
  expect(existsSync(fixture.report)).toBe(false);
});

it('010/AC-002.2 interrupts its installation descendants and removes only its private shim', async () => {
  const fixture = new InstallFixture(`
const child = require('node:child_process').spawn(process.execPath,
  ['-e', 'setInterval(() => {}, 1000);'], { stdio: 'ignore' });
fs.writeFileSync(process.env.XNU_LIFECYCLE_REPORT + '.descendant', String(child.pid));
setInterval(() => {}, 1000);
`);
  const untouched = spawn(process.execPath, ['--no-env-file', '-e', 'setInterval(() => {}, 1000);']);
  const child = spawn(process.execPath, ['--no-env-file', installer], {
    cwd: fixture.root, env: fixture.environment, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  const closed = new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', () => resolve());
  });
  const waitForLifecycle = async (deadline: number): Promise<void> => {
    if (existsSync(`${fixture.report}.descendant`)) return;
    if (child.exitCode !== null || child.signalCode !== null) throw new Error('Installer exited before its lifecycle.');
    if (Date.now() > deadline) throw new Error('Installation lifecycle did not start.');
    await delay(25);
    await waitForLifecycle(deadline);
  };
  // Reaping is asynchronous: the installer has exited once its cleanup ran, but the
  // kernel may still schedule the dying descendants. Poll instead of a fixed sleep so a
  // loaded host cannot turn correct cleanup into a false failure.
  const waitForDeath = async (pid: number, deadline: number): Promise<void> => {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    if (Date.now() > deadline) throw new Error(`Process ${pid} survived the installer interrupt.`);
    await delay(25);
    await waitForDeath(pid, deadline);
  };
  try {
    await waitForLifecycle(Date.now() + 15_000);
    const [record] = fixture.records();
    if (!record) throw new Error('Lifecycle did not write its metadata.');
    child.kill('SIGINT');
    const forceStop = setTimeout(() => child.kill('SIGKILL'), 5_000);
    await closed;
    clearTimeout(forceStop);
    if (child.exitCode !== 130) throw new Error(`Interrupted install returned ${child.exitCode}: ${output}`);
    expect(child.exitCode).toBe(130);
    expect(existsSync(record.shim)).toBe(false);
    const deathDeadline = Date.now() + 10_000;
    await waitForDeath(record.pid, deathDeadline);
    const descendant = Number(readFileSync(`${fixture.report}.descendant`, 'utf8'));
    await waitForDeath(descendant, deathDeadline);
    expect(untouched.exitCode).toBeNull();
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
    const untouchedClosed = new Promise<void>((resolve) => { untouched.once('close', () => resolve()); });
    untouched.kill('SIGTERM');
    await untouchedClosed;
  }
});
