import { spawn } from 'node:child_process';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'bun:test';
import EngineeringProcess from '../engineering-process.mjs';
import OwnedServices from '../owned-services.mjs';

it('010/AC-002.2 closes only owned process groups and preserves a failing child status', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu services '));
  mkdirSync(path.join(root, 'tools/toolchain'), { recursive: true });
  writeFileSync(path.join(root, 'tools/toolchain/runtime.cjs'), '');
  const untouched = spawn(process.execPath, ['--no-env-file', '-e', 'setInterval(() => {}, 1000)']);
  let exitCode: number | undefined;
  const engine = new EngineeringProcess(root);
  const group = new OwnedServices(engine, (code: number) => { exitCode = code; });
  try {
    group.start([
      ['waiting', ['-e', 'setInterval(() => {}, 1000)']],
      ['failure', ['-e', 'setTimeout(() => process.exit(7), 100)']],
    ]);
    await new Promise<void>((resolve, reject) => {
      const started = Date.now();
      const timer = setInterval(() => {
        if (exitCode !== undefined) { clearInterval(timer); resolve(); } else if (Date.now() - started > 5000) { clearInterval(timer); reject(new Error('Owned children did not stop.')); }
      }, 10);
    });
    expect(exitCode).toBe(7);
    expect(untouched.exitCode).toBeNull();
  } finally {
    await group.stop(0);
    untouched.kill('SIGTERM');
    await new Promise<void>((resolve) => { untouched.once('close', () => resolve()); });
    rmSync(root, { recursive: true, force: true });
  }
}, 10_000);
