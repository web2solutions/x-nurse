const fs = require('node:fs');
const path = require('node:path');

/** Test-only application-host assertion, distinct from the Bun engineering tripwire. */
class ApplicationRuntime {
  static exposesBun(runtime) {
    const names = ['bun', 'bun.exe', 'bunx', 'bunx.exe', 'node', 'node.exe'];
    return (runtime.env.PATH ?? '').split(path.delimiter).some((directory) => names.some((name) => {
      const executable = path.resolve(directory || '.', name);
      try {
        fs.accessSync(executable, fs.constants.X_OK);
        if (!fs.statSync(executable).isFile()) return false;
        return !/^node(?:\.exe)?$/u.test(name)
          || /^bun(?:\.exe)?$/u.test(path.basename(fs.realpathSync(executable)));
      } catch {
        return false;
      }
    }));
  }

  static verify(runtime) {
    const expected = runtime.env.XNU_APPLICATION_RUNTIME;
    const actual = runtime.versions.bun ? 'bun' : 'node';
    if (!['bun', 'node'].includes(expected) || expected !== actual) {
      throw new Error(`Application requires ${expected}; received ${actual}.`);
    }
    if (expected === 'node' && ApplicationRuntime.exposesBun(runtime)) {
      throw new Error('Node application PATH must not expose Bun.');
    }
    if (runtime.env.XNU_TOOLING_ATTESTATION_FILE) {
      fs.appendFileSync(runtime.env.XNU_TOOLING_ATTESTATION_FILE, `${JSON.stringify({
        pid: runtime.pid,
        parentPid: runtime.ppid,
        executable: runtime.execPath,
        applicationRuntime: actual,
        nodeVersion: runtime.versions.node,
        bunVersion: runtime.versions.bun,
      })}\n`, { mode: 0o600 });
    }
  }
}

ApplicationRuntime.verify(process);
