import { spawnSync } from 'node:child_process';
import {
  accessSync, constants, realpathSync, statSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Explicit engineering engines and narrowly scoped production application exemptions. */
export default class EngineeringProcess {
  constructor(root = fileURLToPath(new URL('../../', import.meta.url)), environment = process.env,
    bunExecutable = process.execPath) {
    if (!process.versions.bun) throw new Error('Engineering launchers require Bun.');
    this.root = path.resolve(root);
    this.environment = environment;
    this.bunExecutable = bunExecutable;
    this.guard = path.join(this.root, 'tools/toolchain/runtime.cjs');
    this.applicationGuard = path.join(this.root, 'tools/tooling/application-runtime.cjs');
  }

  arguments(args) {
    // Native `run` is not a JavaScript entry: --preload before it prints usage without
    // executing the script. Its manifest entry explicitly preloads the runtime guard.
    return args[0] === 'run' ? ['run', '--no-orphans', ...args.slice(1)]
      : ['--no-orphans', '--no-env-file', '--preload', this.guard, ...args];
  }

  cliArguments(entry, args = []) {
    return this.arguments(['--preload', path.join(this.root, 'tools/tooling/optional-env.mjs'),
      path.resolve(this.root, entry), ...args]);
  }

  command(args, executable = this.bunExecutable) {
    return [executable, ...args].map((part) => `'${String(part).replaceAll("'", "'\\''")}'`).join(' ');
  }

  run(args, environment = this.environment, stdio = 'inherit') {
    return spawnSync(this.bunExecutable, this.arguments(args), {
      cwd: this.root,
      env: environment,
      stdio,
    });
  }

  step(args, environment = this.environment) {
    const result = this.run(args, environment);
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }

  toolingEnvironment(environment = this.environment) {
    return this.runtime() === 'node'
      ? { ...environment, XNU_NODE_EXECUTABLE: this.nodeExecutable() } : { ...environment };
  }

  playwright(args, environment = this.environment) {
    this.step([path.join(this.root, 'node_modules/@playwright/test/cli.js'), ...args],
      this.toolingEnvironment(environment));
  }

  docker(args, environment = this.environment) {
    const result = spawnSync('docker', args, { cwd: this.root, env: environment, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }

  applicationEnvironment(runtime, environment = this.environment) {
    // Browser launchers overlay these values onto their parent environment. Empty strings
    // must override inherited tooling settings; omission would restore the Node tripwire.
    const result = { ...environment, XNU_APPLICATION_RUNTIME: runtime, XNU_TOOLING_RUNTIME: '' };
    if (runtime === 'node') result.PATH = this.nodeApplicationPath(environment);
    if (result.NODE_OPTIONS) {
      const owned = new Set([this.guard]);
      try { owned.add(realpathSync(this.guard)); } catch { /* A fixture may not have a guard. */ }
      result.NODE_OPTIONS = result.NODE_OPTIONS.replace(/(^|\s)--require="([^"]+)"/gu, (token, prefix, preload) => {
        if (owned.has(preload)) return prefix;
        try { if (owned.has(realpathSync(preload))) return prefix; } catch { /* Preserve other caller preloads. */ }
        return token;
      }).trim();
    }
    result.NODE_OPTIONS ??= '';
    return Object.fromEntries(Object.entries(result).filter(([, value]) => typeof value === 'string'));
  }

  nodeApplicationPath(environment = this.environment) {
    const original = environment.PATH ?? this.environment.PATH ?? process.env.PATH ?? '';
    return original.split(path.delimiter).map((directory) => path.resolve(this.root, directory))
      .filter((directory) => !['bun', 'bun.exe', 'bunx', 'bunx.exe', 'node', 'node.exe'].some((name) => {
        const executable = path.join(directory, name);
        try {
          accessSync(executable, constants.X_OK);
          if (!statSync(executable).isFile()) return false;
          return !/^node(?:\.exe)?$/u.test(name)
            || /^bun(?:\.exe)?$/u.test(path.basename(realpathSync(executable)));
        } catch {
          return false;
        }
      })).join(path.delimiter);
  }

  nodeExecutable() {
    const configured = this.environment.XNU_NODE_EXECUTABLE;
    const candidates = configured ? [configured] : (this.environment.PATH ?? '').split(path.delimiter)
      .map((directory) => path.join(directory, process.platform === 'win32' ? 'node.exe' : 'node'));
    const found = candidates.map((candidate) => {
      try {
        accessSync(candidate, constants.X_OK);
        const executable = realpathSync(candidate);
        return /^node(?:\.exe)?$/u.test(path.basename(executable)) ? executable : undefined;
      } catch {
        return undefined;
      }
    }).find(Boolean);
    if (!found) throw new Error('A real Node executable is required for production application acceptance.');
    return found;
  }

  runtime() {
    const runtime = this.environment.E2E_APPLICATION_RUNTIME ?? 'node';
    if (!['node', 'bun'].includes(runtime)) throw new Error('E2E_APPLICATION_RUNTIME must be node or bun.');
    return runtime;
  }

  api(environment) {
    const runtime = this.runtime();
    const cwd = path.join(this.root, 'apps/api');
    const entry = path.join(cwd, 'src/serve.ts');
    const args = runtime === 'node'
      ? ['--require', this.applicationGuard, `--env-file-if-exists=${path.join(this.root, '.env')}`,
        '--experimental-strip-types', '--import', path.join(this.root, 'tools/node-ts/register.mjs'), entry]
      : ['--no-env-file', '--preload', this.applicationGuard, entry];
    return {
      command: this.command(args, runtime === 'node' ? this.nodeExecutable() : this.bunExecutable),
      cwd,
      env: this.applicationEnvironment(runtime, environment),
    };
  }

  site(environment, mode, port) {
    if (!['start', 'dev', 'dev --webpack'].includes(mode)) throw new Error('Unknown Next mode.');
    const runtime = this.runtime();
    const cwd = path.join(this.root, 'apps/site');
    const args = [runtime === 'node' ? '--require' : '--preload', this.applicationGuard,
      path.join(cwd, 'node_modules/next/dist/bin/next'), ...mode.split(' '),
      '--hostname', '127.0.0.1', '--port', String(port)];
    return {
      command: this.command(args, runtime === 'node' ? this.nodeExecutable() : this.bunExecutable),
      cwd,
      env: this.applicationEnvironment(runtime, environment),
    };
  }

  vite(workspace, environment, port) {
    if (!['web', 'backoffice-web', 'model'].includes(workspace)) throw new Error('Unknown Vite workspace.');
    const cwd = path.join(this.root, 'apps', workspace);
    return {
      command: this.command(this.arguments([path.join(cwd, 'node_modules/vite/bin/vite.js'),
        '--host', '127.0.0.1', '--port', String(port), '--strictPort'])),
      cwd,
      env: Object.fromEntries(Object.entries(environment).filter(([, value]) => typeof value === 'string')),
    };
  }
}
