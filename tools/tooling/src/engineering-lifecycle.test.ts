import { spawn, type ChildProcess } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'bun:test';
import EngineeringProcess from '../engineering-process.mjs';

class LifecycleFixture {
  readonly root = mkdtempSync(path.join(tmpdir(), 'xnu lifecycle '));

  readonly markers = ['child.pid', 'descendant.pid'].map((name) => path.join(this.root, name));

  readonly untouched = spawn(process.execPath, ['--no-env-file', '-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });

  wrapper: ChildProcess | undefined;

  constructor() {
    mkdirSync(path.join(this.root, 'tools/toolchain'), { recursive: true });
    copyFileSync(path.resolve('tools/toolchain/runtime.cjs'), path.join(this.root, 'tools/toolchain/runtime.cjs'));
    writeFileSync(path.join(this.root, '.bun-version'), `${process.versions.bun}\n`);
    const descendant = path.join(this.root, 'descendant.mjs');
    const child = path.join(this.root, 'child.mjs');
    writeFileSync(descendant, [
      'import { writeFileSync } from "node:fs";',
      `writeFileSync(${JSON.stringify(this.markers[1])}, String(process.pid));`,
      'setInterval(() => {}, 1000);',
    ].join('\n'));
    writeFileSync(child, [
      'import { spawn } from "node:child_process";',
      'import { writeFileSync } from "node:fs";',
      `spawn(process.execPath, ["--no-env-file", ${JSON.stringify(descendant)}], { stdio: "ignore" });`,
      `writeFileSync(${JSON.stringify(this.markers[0])}, String(process.pid));`,
      'setInterval(() => {}, 1000);',
    ].join('\n'));
    const execution = new EngineeringProcess(this.root);
    writeFileSync(path.join(this.root, 'package.json'), JSON.stringify({
      scripts: { waiting: execution.command(['--no-env-file', child]) },
    }));
  }

  start(mode: string): void {
    const args = mode === 'javascript' ? [path.join(this.root, 'child.mjs')] : ['run', 'waiting'];
    const wrapper = path.join(this.root, 'wrapper.mjs');
    const launcher = ['javascript', 'script facade'].includes(mode) ? [
      `import Engine from ${JSON.stringify(path.resolve('tools/tooling/engineering-process.mjs'))};`,
      `new Engine(${JSON.stringify(this.root)}).step(${JSON.stringify(args)});`,
    ] : [
      'import { spawnSync } from "node:child_process";',
      `spawnSync(process.execPath, ["--no-env-file", ${JSON.stringify(path.join(this.root, 'child.mjs'))}], { stdio: "ignore" });`,
    ];
    writeFileSync(wrapper, launcher.join('\n'));
    const environment = { ...process.env };
    delete environment.BUN_FEATURE_FLAG_NO_ORPHANS;
    if (mode === 'bunfig configuration') {
      writeFileSync(path.join(this.root, 'bunfig.toml'), '[run]\nnoOrphans = true\n');
    }
    if (mode === 'inherited environment') environment.BUN_FEATURE_FLAG_NO_ORPHANS = '1';
    this.wrapper = spawn(process.execPath, ['--no-env-file', wrapper], {
      cwd: this.root, env: environment, stdio: 'ignore',
    });
  }

  pids(): number[] {
    return this.markers.filter((marker) => existsSync(marker))
      .map((marker) => Number(readFileSync(marker, 'utf8')))
      .filter((pid) => Number.isSafeInteger(pid) && pid > 0);
  }

  static alive(pid: number): boolean {
    try { process.kill(pid, 0); return true; } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false;
      throw error;
    }
  }

  static async waitFor(condition: () => boolean): Promise<void> {
    await new Promise<void>((resolve) => {
      const deadline = Date.now() + 3000;
      const timer = setInterval(() => {
        if (condition() || Date.now() >= deadline) {
          clearInterval(timer);
          resolve();
        }
      }, 10);
    });
    expect(condition()).toBe(true);
  }

  cleanup(): void {
    [this.wrapper?.pid, this.untouched.pid, ...this.pids()].forEach((pid) => {
      if (!pid) return;
      try { process.kill(pid, 'SIGKILL'); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
      }
    });
    rmSync(this.root, { recursive: true, force: true });
  }
}

const modes = ['javascript', 'script facade', 'bunfig configuration', 'inherited environment'];
modes.forEach((mode) => {
  it(`010/AC-002.2 cancels only owned descendants when a ${mode} wrapper receives SIGTERM`, async () => {
    const fixture = new LifecycleFixture();
    try {
      fixture.start(mode);
      await LifecycleFixture.waitFor(() => fixture.pids().length === 2);
      fixture.wrapper?.kill('SIGTERM');
      await LifecycleFixture.waitFor(
        () => fixture.pids().every((pid) => !LifecycleFixture.alive(pid)),
      );
      expect(fixture.untouched.exitCode).toBeNull();
      expect(LifecycleFixture.alive(fixture.untouched.pid!)).toBe(true);
    } finally {
      fixture.cleanup();
    }
  }, 10_000);
});
