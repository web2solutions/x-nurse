import { spawnSync } from 'node:child_process';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import PackageScan from './package-scan.ts';

describe('release package (035/FR-005, NFR-004)', () => {
  let root = '';
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  const scan = () => new PackageScan(root).findings();

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'xnurse-package-'));
    write('apps/site/.next/static/chunks/a.js', 'fetch("https://api.example.test")');
    write('apps/web/dist/assets/a.js', 'M1.5.7.7 1.3 1.5 9.1.5.5');
    write('apps/backoffice-web/dist/index.html', '<html>');
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('accepts source, built pages, local addresses, versions, and the example of the settings', () => {
    write('.env.example', 'API_HOST=127.0.0.1');
    write('apps/api/src/a.ts', "['10.0.0.1', '192.168.1.5', '172.16.0.1', '203.0.113.9', 'Chrome/131.0.0.0', '300.1.1.1']");
    write('node_modules/x/index.js', 'const dns = "9.9.9.9"');
    expect(scan()).toEqual([]);
  });

  it('refuses a secret, a settings file, and the address of a server, and never prints the value', () => {
    const address = ['93', '184', '216', '34'].join('.');
    write('apps/api/key.pem', ['-----BEGIN', 'PRIVATE KEY-----'].join(' '));
    write('apps/api/.env', 'A=1');
    write('.env.production', 'A=1');
    write('infra/a.conf', `server ${address};`);
    write('infra/b.conf', `proxy_pass http://${address}:80;`);
    write('apps/web/dist/assets/b.js', `x="https://${address}/v1"`);
    const found = scan();
    expect(found.sort()).toEqual([
      '.env.production: settings-file',
      'apps/api/.env: settings-file',
      'apps/api/key.pem: private-key',
      'apps/web/dist/assets/b.js: server-address',
      'infra/a.conf: server-address',
      'infra/b.conf: server-address',
    ]);
    expect(found.join()).not.toContain(address);
  });

  it('reads the numbers of a drawing as a drawing, and still refuses an address in it', () => {
    const address = ['93', '184', '216', '34'].join('.');
    write('infra/server/panel/flags/a.svg', '<svg><path d="M1 2c 5.4.2.2 7.1.6.2"/></svg>');
    expect(scan()).toEqual([]);
    write('infra/server/panel/flags/b.svg', `<svg><text>${address}</text></svg>`);
    write('infra/server/panel/flags/c.svg', `<svg><a href="http://${address}/x"/></svg>`);
    expect(scan().sort()).toEqual([
      'infra/server/panel/flags/b.svg: server-address',
      'infra/server/panel/flags/c.svg: server-address',
    ]);
  });

  it('refuses a package without its built pages', () => {
    rmSync(path.join(root, 'apps/web'), { recursive: true });
    expect(scan()).toEqual(['apps/web/dist/: not built']);
  });
});

describe('package.sh', () => {
  it('refuses a short commit and an address that is not public, before it builds', () => {
    const run = (commit: string, env: Record<string, string>) => {
      const output = mkdtempSync(path.join(tmpdir(), 'xnurse-output-'));
      // Stands in for Linux: the checks come before anything is built.
      writeFileSync(path.join(output, 'uname'), '#!/bin/sh\necho Linux\n', { mode: 0o755 });
      const result = spawnSync('bash', ['infra/server/package.sh', '.', commit, output], {
        encoding: 'utf8', env: { PATH: `${output}:${process.env.PATH}`, HOME: output, ...env },
      });
      rmSync(output, { recursive: true, force: true });
      return `${result.status} ${result.stderr}`;
    };
    const commit = 'a'.repeat(40);
    expect(run('abc', {})).toContain('2 package.sh: COMMIT must be a full SHA');
    expect(run(commit, {})).toContain('2 package.sh: VITE_API_URL must be a public https address');
    expect(run(commit, { VITE_API_URL: 'http://127.0.0.1:8788' })).toContain('VITE_API_URL');
  });
});
