const fs = require('node:fs');
const path = require('node:path');

/** Validate the production host before loading API or Next. CI also records the launch. */
class ApplicationRuntime {
  static verify(runtime) {
    const pin = fs.readFileSync(path.resolve(__dirname, '../../.bun-version'), 'utf8').trim();
    if ((runtime.env.XNU_APPLICATION_RUNTIME ?? 'bun') !== 'bun' || runtime.versions.bun !== pin
        || !/^bun(?:\.exe)?$/u.test(path.basename(runtime.execPath))) {
      throw new Error(`Application requires Bun ${pin}.`);
    }
    if (runtime.env.XNU_TOOLING_ATTESTATION_FILE) {
      fs.appendFileSync(runtime.env.XNU_TOOLING_ATTESTATION_FILE, `${JSON.stringify({
        pid: runtime.pid,
        parentPid: runtime.ppid,
        executable: runtime.execPath,
        applicationRuntime: 'bun',
        bunVersion: runtime.versions.bun,
      })}\n`, { mode: 0o600 });
    }
  }
}

ApplicationRuntime.verify(process);
