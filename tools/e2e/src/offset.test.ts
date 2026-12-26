import { spawnSync } from 'node:child_process';
import { expect, test } from 'bun:test';
import PortOffset from './port-offset.ts';

// 010/T-277, FR-005. A regressed launcher can neither reach Postgres nor start Docker.
const server = 'postgres://localhost:1/preflight';
const targets = {
  DATABASE_URL: server,
  MIGRATION_DATABASE_URL: server,
  EMPTY_CATALOG_DATABASE_URL: `${server}_empty`,
  EMPTY_CATALOG_MIGRATION_DATABASE_URL: `${server}_empty`,
};

test('010/AC-005.1 local preflight rejects blank or malformed ownership before setup', () => {
  ['local-database', 'guide-seed', 'site-cache', 'catalog-ac', 'empty-catalog'].forEach((name) => {
    ['', '  ', '0x0', '1.5', '-1', '99999'].forEach((offset) => {
      const run = spawnSync(process.execPath, ['--no-env-file', `tools/e2e/${name}.mjs`], {
        env: {
          ...targets, PATH: '', E2E_PORT_OFFSET: offset, CI: '',
        },
        timeout: 5000,
        encoding: 'utf8',
      });
      expect(run.status).toBe(1);
      expect(run.stderr, name).toContain('E2E_PORT_OFFSET');
      expect(run.stdout).not.toContain('owned database');
    });
  });
});

test('010/T-277 omitted ownership fails, explicit zero and the last safe port work', () => {
  expect(() => PortOffset.local(undefined)).toThrow(/required/u);
  expect(PortOffset.local('0')).toBe(0);
  expect(PortOffset.local('56547')).toBe(56547);
  expect(() => PortOffset.local('56548')).toThrow(/E2E_PORT_OFFSET/u);
});
