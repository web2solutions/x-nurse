import {
  afterEach, describe, expect, test,
} from 'bun:test';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assertProductionSiteStamp from './assert-production-site-stamp.ts';
import SiteBuildStamp from './site-build-stamp.ts';

const directories: string[] = [];
const expected = {
  api: 'http://127.0.0.1:8788',
  web: 'http://127.0.0.1:5176',
  site: 'http://127.0.0.1:3100',
  backoffice: 'http://127.0.0.1:5177',
};
const previous = process.env.E2E_SITE_PRODUCTION;

afterEach(() => {
  if (previous === undefined) delete process.env.E2E_SITE_PRODUCTION;
  else process.env.E2E_SITE_PRODUCTION = previous;
  directories.splice(0).forEach((directory) => {
    rmSync(directory, { recursive: true, force: true });
  });
});

describe('024/FR-005 production stamp assertion', () => {
  test('024/AC-005.1 skips the stamp check outside a production site suite', () => {
    delete process.env.E2E_SITE_PRODUCTION;
    expect(() => assertProductionSiteStamp(expected)).not.toThrow();
  });

  test('024/AC-005.1 refuses a production suite whose stamp is missing', () => {
    process.env.E2E_SITE_PRODUCTION = '1';
    const root = mkdtempSync(path.join(tmpdir(), 'xnu-024-assert-stamp-'));
    directories.push(root);
    mkdirSync(path.join(root, 'apps/site/.next'), { recursive: true });
    writeFileSync(path.join(root, 'apps/site/.next/BUILD_ID'), 'build-id');
    const cwd = process.cwd();
    process.chdir(root);
    try {
      expect(() => assertProductionSiteStamp(expected)).toThrow(/stamp missing/u);
      new SiteBuildStamp(root).write({
        api: 'http://127.0.0.1:8788',
        web: 'http://127.0.0.1:5176',
        site: 'http://127.0.0.1:3100',
        backoffice: 'http://127.0.0.1:5177',
      });
      expect(() => assertProductionSiteStamp(expected)).not.toThrow();
    } finally {
      process.chdir(cwd);
    }
  });
});
