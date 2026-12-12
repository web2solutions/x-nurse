const fs = require('node:fs');
const path = require('node:path');

// The explicit Bun preload validates its pin even outside a guarded engineering shell.
// NODE_OPTIONS is the inherited Node fallback tripwire; application launchers remove it.
class RuntimeGuard {
  constructor(fileSystem, filePath) {
    this.fileSystem = fileSystem;
    this.filePath = filePath;
  }

  verify(runtime) {
    if (!runtime.versions.bun && runtime.env.XNU_TOOLING_RUNTIME !== 'required') return;
    const expected = this.fileSystem.readFileSync(
      this.filePath.resolve(__dirname, '../../.bun-version'), 'utf8',
    ).trim();
    if (!/^\d+\.\d+\.\d+$/u.test(expected)
      || runtime.versions.bun !== expected
      || !/^bun(?:\.exe)?$/u.test(this.filePath.basename(runtime.execPath))) {
      throw new Error(`Engineering commands require Bun ${expected}; a Node fallback is not allowed.`);
    }
    runtime.env.XNU_TOOLING_RUNTIME = 'required';
    const guard = this.fileSystem.realpathSync(this.filePath.resolve(__dirname, 'runtime.cjs'));
    const token = `--require="${guard}"`;
    const options = runtime.env.NODE_OPTIONS ?? '';
    const inherited = [...options.matchAll(/(?:^|\s)--require="([^"]+)"/gu)].some((match) => {
      try { return this.fileSystem.realpathSync(match[1]) === guard; } catch { return false; }
    });
    if (!inherited) {
      runtime.env.NODE_OPTIONS = `${options ? `${options} ` : ''}${token}`;
    }
    if (runtime.env.XNU_TOOLING_ATTESTATION_FILE) {
      this.fileSystem.appendFileSync(runtime.env.XNU_TOOLING_ATTESTATION_FILE, `${JSON.stringify({
        pid: runtime.pid,
        parentPid: runtime.ppid,
        executable: runtime.execPath,
        bunVersion: runtime.versions.bun,
      })}\n`, { mode: 0o600 });
    }
  }
}

new RuntimeGuard(fs, path).verify(process);
