import { spawn } from 'node:child_process';
import {
  existsSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'bun:test';

test('010/AC-002.2, AC-007.1 native watch reruns an edited test and stops its owned process', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'xnu watch '));
  const fixture = path.join(directory, 'feedback.test.ts');
  const first = path.join(directory, 'initial');
  const edited = path.join(directory, 'edited');
  const body = (marker: string) => `import { test, expect } from 'bun:test';
import { writeFileSync } from 'node:fs';
test('real watch feedback', () => { expect(2 + 2).toBe(4); writeFileSync(${JSON.stringify(marker)}, 'passed'); });\n`;
  writeFileSync(fixture, body(first));
  const guard = fileURLToPath(new URL('../../toolchain/runtime.cjs', import.meta.url));
  const child = spawn(process.execPath, ['test', '--preload', guard, '--watch', fixture], {
    cwd: directory,
    // Bun hides passing tests when one of these says that an AI agent runs it, so the child
    // would never print the name that this test reads.
    env: {
      ...process.env, NODE_OPTIONS: '', CLAUDECODE: '', AGENT: '', REPL_ID: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  const closed = new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', () => resolve());
  });
  const deadline = Date.now() + 30_000;
  const waitFor = async (marker: string): Promise<void> => {
    if (existsSync(marker)) return;
    if (Date.now() >= deadline) throw new Error(`Watch did not produce ${path.basename(marker)}.`);
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(`Watch exited early: ${output}`);
    await delay(25);
    await waitFor(marker);
  };
  try {
    await waitFor(first);
    writeFileSync(fixture, body(edited));
    await waitFor(edited);
    expect(output).toContain('real watch feedback');
    child.kill('SIGINT');
    const forceStop = setTimeout(() => child.kill('SIGKILL'), 5_000);
    await closed;
    clearTimeout(forceStop);
    expect(child.signalCode).not.toBe('SIGKILL');
    expect(child.exitCode !== null || child.signalCode !== null).toBe(true);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
    rmSync(directory, { recursive: true, force: true });
  }
});
