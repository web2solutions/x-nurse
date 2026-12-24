import {
  afterEach, describe, expect, test,
} from 'bun:test';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import WriteSiteStamp from './write-site-stamp.ts';

const directories: string[] = [];

afterEach(() => directories.splice(0).forEach((directory) => {
  rmSync(directory, { recursive: true, force: true });
}));

describe('024/FR-005 write site build stamp', () => {
  test('024/AC-005.1 writes the compiled origins for the suite', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'xnu-024-write-stamp-'));
    directories.push(root);
    mkdirSync(path.join(root, 'apps/site/.next'), { recursive: true });
    writeFileSync(path.join(root, 'apps/site/.next/BUILD_ID'), 'build-id');
    const result = spawnSync(process.execPath, [
      path.join(process.cwd(), 'tools/e2e/src/write-site-stamp.ts'),
    ], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        API_ORIGIN: 'http://127.0.0.1:8788',
        NEXT_PUBLIC_API_URL: 'http://127.0.0.1:8788',
        NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:5176',
        NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3100',
        BACKOFFICE_ORIGIN: 'http://127.0.0.1:5177',
      },
    });
    expect(result.status, result.stderr).toBe(0);
    const stamp = path.join(root, 'apps/site/.next/xnu-build-origins.json');
    expect(existsSync(stamp)).toBe(true);
    expect(JSON.parse(readFileSync(stamp, 'utf8'))).toEqual({
      buildId: 'build-id',
      api: 'http://127.0.0.1:8788',
      web: 'http://127.0.0.1:5176',
      site: 'http://127.0.0.1:3100',
      backoffice: 'http://127.0.0.1:5177',
    });
    const valid = {
      API_ORIGIN: 'http://127.0.0.1:8788',
      NEXT_PUBLIC_API_URL: 'http://127.0.0.1:8788',
      NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:5176',
      NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3100',
      BACKOFFICE_ORIGIN: 'http://127.0.0.1:5177',
    };
    WriteSiteStamp.execute(root, valid);
    ['', 'http://127.0.0.1:8948'].forEach((url) => {
      expect(() => WriteSiteStamp.execute(root, { ...valid, NEXT_PUBLIC_API_URL: url })).toThrow();
    });
  });

  test('024/AC-005.1 refuses to write a stamp without origins', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'xnu-024-write-stamp-missing-'));
    directories.push(root);
    const result = spawnSync(process.execPath, [
      path.join(process.cwd(), 'tools/e2e/src/write-site-stamp.ts'),
    ], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        API_ORIGIN: '',
        NEXT_PUBLIC_API_URL: '',
        NEXT_PUBLIC_APP_URL: '',
        NEXT_PUBLIC_SITE_URL: '',
        BACKOFFICE_ORIGIN: '',
      },
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Site build stamp needs');
    expect(() => WriteSiteStamp.execute(root, {})).toThrow('Site build stamp needs');
  });
});
