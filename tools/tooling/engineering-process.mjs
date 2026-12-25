import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Bun process launches with separate tooling and application attestations. */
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

  playwright(args, environment = this.environment) {
    this.step([path.join(this.root, 'node_modules/@playwright/test/cli.js'), ...args], environment);
  }

  docker(args, environment = this.environment) {
    const result = spawnSync('docker', args, { cwd: this.root, env: environment, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }

  applicationEnvironment(runtime, environment = this.environment) {
    const requested = [runtime, this.environment.E2E_APPLICATION_RUNTIME, environment.E2E_APPLICATION_RUNTIME];
    if (requested.some((value) => value !== undefined && value !== 'bun')) {
      throw new Error('E2E_APPLICATION_RUNTIME must be bun.');
    }
    // Browser launchers overlay these values onto their parent environment. Empty strings
    // must override inherited tooling settings; omission would restore the Node tripwire.
    const result = { ...environment, XNU_APPLICATION_RUNTIME: runtime, XNU_TOOLING_RUNTIME: '' };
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

  api(environment, frozenAt) {
    const clock = frozenAt ? ['--preload', path.join(this.root, 'e2e/frozen-clock.mjs')] : [];
    const env = this.applicationEnvironment('bun', environment);
    if (frozenAt) env.E2E_FROZEN_NOW = frozenAt;
    const cwd = path.join(this.root, 'apps/api');
    return {
      command: this.command(['--no-orphans', '--no-env-file', '--preload', this.applicationGuard,
        '--preload', path.join(this.root, 'tools/tooling/optional-env.mjs'), ...clock, path.join(cwd, 'src/serve.ts')]),
      cwd,
      env,
    };
  }

  site(environment, mode, port) {
    if (!['start', 'dev', 'dev --webpack'].includes(mode)) throw new Error('Unknown Next mode.');
    const cwd = path.join(this.root, 'apps/site');
    const args = ['--no-orphans', '--no-env-file', '--preload', this.applicationGuard, '--bun',
      path.join(cwd, 'node_modules/next/dist/bin/next'), ...mode.split(' '),
      '--hostname', '127.0.0.1', '--port', String(port)];
    return {
      command: this.command(args),
      cwd,
      env: this.applicationEnvironment('bun', environment),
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
