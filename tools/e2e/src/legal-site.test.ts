import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'bun:test';

const roots: string[] = [];
const script = path.resolve('tools/e2e/legal-site.sh');
const workflow = 'workflow-24';
const revision = 'b'.repeat(40);

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-site-transfer-'));
  roots.push(root);
  const site = path.join(root, 'apps/site/.next');
  const archive = path.join(root, 'tools/e2e/.legal-site', `${workflow}-${revision}.tar`);
  [
    'BUILD_ID', 'xnu-build-origins.json', 'routes-manifest.json', 'required-server-files.json',
    'static/style.css', 'server/app/index.js', 'cache/webpack/stale', 'dev/private',
  ].forEach((file) => {
    mkdirSync(path.dirname(path.join(site, file)), { recursive: true });
    writeFileSync(path.join(site, file), file);
  });
  const run = (job: string, node: string, overrides = {}) => spawnSync('bash', [script], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      XNU_CI_JOB: job,
      XNU_CI_WORKFLOW_ID: workflow,
      XNU_CI_SHA: revision,
      XNU_CI_NODE_TOTAL: '4',
      XNU_CI_NODE_INDEX: node,
      ...overrides,
    },
    encoding: 'utf8',
  });
  return { site, archive, run };
}

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

test('024/T-004 T-011 only slice zero snapshots the pristine stamped site for legal refresh', () => {
  const { site, archive, run } = fixture();
  expect(run('e2e-main', '1').status).toBe(0);
  expect(run('e2e-main (2)', '1').status).toBe(0);
  expect(existsSync(archive)).toBe(false);
  const saved = run('e2e-main', '0');
  expect(saved.status, saved.stderr).toBe(0);
  expect(existsSync(archive)).toBe(true);
  expect(run('e2e', '0').status).not.toBe(0);
  renameSync(site, `${site}-worker`);
  expect(run('e2e', '0', { XNU_CI_WORKFLOW_ID: 'another' }).status).not.toBe(0);
  expect(run('e2e', '0', { XNU_CI_SHA: 'c'.repeat(40) }).status).not.toBe(0);
  const restored = run('e2e', '0');
  expect(restored.status, restored.stderr).toBe(0);
  expect(readFileSync(path.join(site, 'BUILD_ID'), 'utf8')).toBe('BUILD_ID');
  expect(readFileSync(path.join(site, 'server/app/index.js'), 'utf8')).toBe('server/app/index.js');
  expect(existsSync(path.join(site, 'cache'))).toBe(false);
  expect(existsSync(path.join(site, 'dev'))).toBe(false);
});

test('024/AC-012.1 rejects missing or altered production build artifacts before serving', () => {
  const { site, archive, run } = fixture();
  expect(run('e2e-isolated', '0').status).not.toBe(0);
  expect(run('e2e-main', '0', { XNU_CI_WORKFLOW_ID: '../invalid' }).status).not.toBe(0);
  expect(run('e2e-main', '0').status).toBe(0);
  rmSync(path.join(site, 'xnu-build-origins.json'));
  expect(run('e2e-main', '0').status).not.toBe(0);
  renameSync(site, `${site}-worker`);
  writeFileSync(archive, 'changed');
  expect(run('e2e', '0').status).not.toBe(0);
  expect(existsSync(site)).toBe(false);
});
