import { spawn, spawnSync } from 'node:child_process';
import {
  accessSync, constants as fileConstants, mkdtempSync, readFileSync, realpathSync,
  rmSync, writeFileSync,
} from 'node:fs';
import { constants as osConstants, tmpdir } from 'node:os';
import path from 'node:path';

/** Frozen installation with a private Bun launcher for trusted dependency lifecycles. */
export default class FrozenInstaller {
  constructor(root = process.cwd(), environment = process.env) {
    this.root = path.resolve(root);
    this.environment = environment;
    this.guard = path.join(this.root, 'tools/toolchain/runtime.cjs');
  }

  static quote(value) {
    return `'${String(value).replaceAll("'", "'\\''")}'`;
  }

  verifyRuntime() {
    const expected = readFileSync(path.join(this.root, '.bun-version'), 'utf8').trim();
    if (!/^\d+\.\d+\.\d+$/u.test(expected) || process.versions.bun !== expected
      || !/^bun(?:\.exe)?$/u.test(path.basename(process.execPath))) {
      throw new Error(`Frozen installation requires Bun ${expected}.`);
    }
    if (process.platform === 'win32') {
      throw new Error('The frozen installer requires a POSIX shell (macOS or Linux).');
    }
    accessSync(this.guard, fileConstants.R_OK);
  }

  verifyPolicy() {
    const manifest = JSON.parse(readFileSync(path.join(this.root, 'package.json'), 'utf8'));
    const trust = manifest && typeof manifest === 'object' ? manifest.trustedDependencies : undefined;
    if (!Array.isArray(trust) || trust.length !== 1 || trust[0] !== 'argon2') {
      throw new Error('Frozen installation requires trustedDependencies exactly ["argon2"]; refusing unapproved lifecycle execution.');
    }
  }

  captureNode() {
    if (this.environment.XNU_NODE_EXECUTABLE) return this.environment.XNU_NODE_EXECUTABLE;
    const candidates = (this.environment.PATH ?? '').split(path.delimiter)
      .map((directory) => path.join(directory, 'node'));
    return candidates.map((candidate) => {
      try {
        accessSync(candidate, fileConstants.X_OK);
        const resolved = realpathSync(candidate);
        return path.basename(resolved) === 'node' ? resolved : undefined;
      } catch {
        return undefined;
      }
    }).find(Boolean);
  }

  childEnvironment(directory, nodeExecutable) {
    const token = `--require="${this.guard}"`;
    const options = this.environment.NODE_OPTIONS ?? '';
    return {
      ...this.environment,
      PATH: `${directory}${path.delimiter}${this.environment.PATH ?? ''}`,
      ...(nodeExecutable ? { XNU_NODE_EXECUTABLE: nodeExecutable } : {}),
      XNU_TOOLING_RUNTIME: 'required',
      BUN_FEATURE_FLAG_NO_ORPHANS: '1',
      NODE_OPTIONS: options.includes(token) ? options : `${options ? `${options} ` : ''}${token}`,
    };
  }

  static signal(child, signal) {
    if (!child.pid) return;
    try {
      child.kill(signal);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }

  verifyTrust(environment) {
    const result = spawnSync(process.execPath, ['pm', 'untrusted'], {
      cwd: this.root, env: environment, encoding: 'utf8',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error('Cannot validate Bun lifecycle trust policy; inspect bun pm untrusted.');
    }
    // A colored parent (a bun test worker exports FORCE_COLOR) makes bun bold the
    // untrusted count; strip SGR sequences before matching the policy sentences.
    const report = result.stdout.split('\u001b[').map((piece, index) => {
      if (index === 0) return piece;
      const end = piece.indexOf('m');
      return end === -1 ? piece : piece.slice(end + 1);
    }).join('');
    if (/Found 0 untrusted dependencies with scripts\./u.test(report)) return;
    if (report.includes('These dependencies had their lifecycle scripts blocked during install.')) {
      throw new Error('Frozen installation found blocked lifecycle scripts. Inspect bun pm untrusted and the approved trust policy.');
    }
    throw new Error('Cannot validate Bun lifecycle trust policy; inspect bun pm untrusted.');
  }

  async install() {
    this.verifyRuntime();
    this.verifyPolicy();
    // Capture the real production host before the child-only node launcher changes PATH.
    const nodeExecutable = this.captureNode();
    const directory = mkdtempSync(path.join(tmpdir(), 'xnu-bun-install-'));
    let child;
    let interrupted;
    let forceStop;
    const interrupt = (signal) => {
      if (interrupted) {
        FrozenInstaller.signal(child, 'SIGKILL');
        return;
      }
      interrupted = signal;
      FrozenInstaller.signal(child, signal);
      forceStop = setTimeout(() => FrozenInstaller.signal(child, 'SIGKILL'), 3000);
    };
    const onInterrupt = () => interrupt('SIGINT');
    const onTerminate = () => interrupt('SIGTERM');
    try {
      writeFileSync(path.join(directory, 'node'), `#!/bin/sh\nexec ${FrozenInstaller.quote(process.execPath)} --no-env-file --no-orphans --preload ${FrozenInstaller.quote(this.guard)} "$@"\n`, { mode: 0o700 });
      // `install` is a native Bun command. A JavaScript --preload before this facade
      // does not prove execution. The actual lifecycle launcher preloads the guard.
      child = spawn(process.execPath, ['--no-orphans', 'install', '--frozen-lockfile'], {
        cwd: this.root,
        env: this.childEnvironment(directory, nodeExecutable),
        stdio: 'inherit',
      });
      process.on('SIGINT', onInterrupt);
      process.on('SIGTERM', onTerminate);
      const result = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', (code, signal) => resolve({ code, signal }));
      });
      const signal = interrupted ?? result.signal;
      if (!signal && result.code === 0) {
        this.verifyTrust(this.childEnvironment(directory, nodeExecutable));
      }
      return signal ? 128 + (osConstants.signals[signal] ?? 1) : result.code ?? 1;
    } finally {
      process.off('SIGINT', onInterrupt);
      process.off('SIGTERM', onTerminate);
      clearTimeout(forceStop);
      // Only signal the owned Bun process. Its --no-orphans policy owns descendants;
      // a process group or another checkout's PID is never targeted.
      if (child && child.exitCode === null && child.signalCode === null) FrozenInstaller.signal(child, 'SIGKILL');
      rmSync(directory, { recursive: true, force: true });
    }
  }
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 2) throw new Error('Frozen installation accepts no additional flags.');
    process.exitCode = await new FrozenInstaller().install();
  } catch (error) {
    process.stderr.write(`install:frozen: ${error.message}\n`);
    process.exitCode = 1;
  }
}
