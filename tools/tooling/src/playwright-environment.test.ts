import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'bun:test';
import EngineeringProcess from '../engineering-process.mjs';

it('010/AC-002.1, AC-006.1 real Playwright webServer overlays exempt only application hosts', async () => {
  const root = process.cwd();
  const execution = new EngineeringProcess(root);
  const node = execution.nodeExecutable();
  const parentWorker = process.env.JEST_WORKER_ID;
  const parentGuard = process.env.XNU_TOOLING_RUNTIME;
  const fixture = mkdtempSync(path.join(tmpdir(), 'xnu playwright env '));
  // Reserve distinct ephemeral ports together; a collision after release fails closed
  // because Playwright never reuses an existing server.
  const reservations = [createServer(), createServer(), createServer()];
  await Promise.all(reservations.map((server) => new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  })));
  const ports = reservations.map((server) => {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing reserved TCP port.');
    return address.port;
  });
  await Promise.all(reservations.map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => { if (error) reject(error); else resolve(); });
  })));

  try {
    writeFileSync(path.join(fixture, 'package.json'), '{"type":"module"}\n');
    writeFileSync(path.join(fixture, 'third-party.cjs'), 'process.env.XNU_THIRD_PARTY_PRELOAD = "kept";\n');
    writeFileSync(path.join(fixture, 'server.mjs'), `
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
createServer((request, response) => {
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify({
    runtime: process.versions.bun ? 'bun' : 'node', executable: process.execPath,
    marker: process.env.XNU_TOOLING_RUNTIME, options: process.env.NODE_OPTIONS,
    applicationRuntime: process.env.XNU_APPLICATION_RUNTIME,
    thirdParty: process.env.XNU_THIRD_PARTY_PRELOAD ?? '',
    bunOnPath: spawnSync('bun', ['--version']).error?.code ?? 'found',
  }));
}).listen(Number(process.env.XNU_FIXTURE_PORT), '127.0.0.1');
`);
    writeFileSync(path.join(fixture, 'playwright.config.mjs'), `
import EngineeringProcess from ${JSON.stringify(path.join(root, 'tools/tooling/engineering-process.mjs'))};
const execution = new EngineeringProcess(${JSON.stringify(root)});
const directory = ${JSON.stringify(fixture)};
const ports = ${JSON.stringify(ports)};
const webServer = ['node', 'node', 'bun'].map((runtime, index) => {
  const environment = { ...process.env, XNU_FIXTURE_PORT: String(ports[index]) };
  if (index === 1) environment.NODE_OPTIONS += ' --trace-warnings --require="' + directory + '/third-party.cjs"';
  const command = execution.command([
    runtime === 'node' ? '--require' : '--preload', execution.applicationGuard,
    directory + '/server.mjs',
  ], runtime === 'node' ? execution.nodeExecutable() : process.execPath);
  return { command, cwd: directory, env: execution.applicationEnvironment(runtime, environment),
    url: 'http://127.0.0.1:' + ports[index], reuseExistingServer: false, timeout: 10000 };
});
export default { testDir: directory, testMatch: 'boundary.spec.mjs', workers: 1,
  retries: 0, reporter: 'line', webServer };
`);
    writeFileSync(path.join(fixture, 'boundary.spec.mjs'), `
import { test, expect } from ${JSON.stringify(path.join(root, 'node_modules/@playwright/test/index.mjs'))};
import { spawnSync } from 'node:child_process';
test('real application boundaries under an inherited engineering guard', async ({ request }) => {
  expect(Boolean(process.versions.bun)).toBe(true);
  expect(process.env.JEST_WORKER_ID).toBeUndefined();
  const forbidden = spawnSync(${JSON.stringify(node)}, ['-e', 'process.stdout.write("must not run")'],
    { env: process.env, encoding: 'utf8' });
  expect(forbidden.status).not.toBe(0);
  expect(forbidden.stdout).toBe('');
  expect(forbidden.stderr).toContain('Engineering commands require Bun');
  const ports = ${JSON.stringify(ports)};
  for (const [index, port] of ports.entries()) {
    const response = await request.get('http://127.0.0.1:' + port);
    expect(response.ok()).toBe(true);
    const data = await response.json();
    const runtime = index === 2 ? 'bun' : 'node';
    expect(data.runtime).toBe(runtime);
    expect(data.applicationRuntime).toBe(runtime);
    expect(data.executable).toBe(index === 2 ? ${JSON.stringify(process.execPath)} : ${JSON.stringify(node)});
    expect(data.marker).toBe('');
    expect(data.options).not.toContain('tools/toolchain/runtime.cjs');
    expect(data.bunOnPath).toBe('ENOENT');
    if (index === 1) {
      expect(data.thirdParty).toBe('kept');
      expect(data.options).toContain('third-party.cjs');
      expect(data.options).toContain('--trace-warnings');
    } else expect(data.options).toBe('');
  }
});
`);
    const command = [
      `. ${execution.command([], path.join(root, 'tools/toolchain/environment.sh'))}`,
      `exec ${execution.command(['--no-env-file', '--no-orphans', '--preload', execution.guard,
        path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--config',
        path.join(fixture, 'playwright.config.mjs')])}`,
    ].join('\n');
    const evidence = path.join(fixture, 'runtime.jsonl');
    const environment: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: [path.dirname(node), '/usr/bin', '/bin'].join(path.delimiter),
      NODE_OPTIONS: '',
      XNU_NODE_EXECUTABLE: node,
      XNU_TOOLING_ATTESTATION_FILE: evidence,
    };
    // Bun's isolated unit worker exposes Jest compatibility metadata. The nested
    // Playwright runner owns its own workers; keep the sourced engineering guard intact.
    delete environment.JEST_WORKER_ID;
    const result = spawnSync('sh', ['-c', command], {
      cwd: root,
      env: environment,
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
    expect(process.env.JEST_WORKER_ID).toBe(parentWorker);
    expect(process.env.XNU_TOOLING_RUNTIME).toBe(parentGuard);
    expect(result.stdout).toContain('1 passed');
    const records = readFileSync(evidence, 'utf8').trim().split('\n')
      .map((line) => JSON.parse(line) as { applicationRuntime?: string });
    expect(records.filter((record) => record.applicationRuntime === 'node')).toHaveLength(2);
    expect(records.filter((record) => record.applicationRuntime === 'bun')).toHaveLength(1);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
