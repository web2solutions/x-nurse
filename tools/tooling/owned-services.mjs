import { spawn } from 'node:child_process';

/** Own each detached process group, so a developer interrupt cannot stop another checkout. */
export default class OwnedServices {
  constructor(engine, exit = (code) => process.exit(code)) {
    this.engine = engine;
    this.exit = exit;
    this.children = [];
    this.stopping = false;
  }

  start(services) {
    services.forEach(([name, args]) => {
      const child = spawn(this.engine.bunExecutable, this.engine.arguments(args), {
        cwd: this.engine.root,
        env: process.env,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.children.push(child);
      this.prefix(child.stdout, process.stdout, name);
      this.prefix(child.stderr, process.stderr, name);
      child.on('error', (error) => {
        process.stderr.write(`[${name}] ${error.message}\n`);
        void this.stop(1);
      });
      child.on('exit', (code) => {
        if (!this.stopping) void this.stop(code ?? 1);
      });
    });
  }

  prefix(source, target, name) {
    let rest = '';
    source.on('data', (chunk) => {
      const lines = (rest + chunk.toString()).split('\n');
      rest = lines.pop() ?? '';
      lines.forEach((line) => target.write(`[${name}] ${line}\n`));
    });
    source.on('end', () => {
      if (rest) target.write(`[${name}] ${rest}\n`);
    });
  }

  signal(child, signal) {
    if (!child.pid) return;
    try {
      if (process.platform === 'win32') child.kill(signal);
      else process.kill(-child.pid, signal);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }

  async stop(code) {
    if (this.stopping) return;
    this.stopping = true;
    let status = code;
    try {
      this.children.forEach((child) => this.signal(child, 'SIGTERM'));
      await Promise.all(this.children.map((child) => new Promise((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) { resolve(); return; }
        const timer = setTimeout(() => {
          this.signal(child, 'SIGKILL');
        }, 3000);
        child.once('close', () => { clearTimeout(timer); resolve(); });
      })));
    } catch (error) {
      process.stderr.write(`dev: owned-service cleanup failed: ${error.message}\n`);
      status = 1;
    }
    this.exit(status);
  }
}
