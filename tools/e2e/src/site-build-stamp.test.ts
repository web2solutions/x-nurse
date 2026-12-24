import {
  afterEach, describe, expect, test,
} from 'bun:test';
import {
  mkdtempSync, mkdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import SiteBuildStamp from './site-build-stamp.ts';

const directories: string[] = [];

function fixture(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-024-stamp-'));
  directories.push(root);
  mkdirSync(path.join(root, 'apps/site/.next'), { recursive: true });
  writeFileSync(path.join(root, 'apps/site/.next/BUILD_ID'), 'build-id');
  return root;
}

const origins = {
  api: 'http://127.0.0.1:8788',
  web: 'http://127.0.0.1:5176',
  site: 'http://127.0.0.1:3100',
  backoffice: 'http://127.0.0.1:5177',
};

afterEach(() => directories.splice(0).forEach((directory) => {
  rmSync(directory, { recursive: true, force: true });
}));

describe('024/FR-005 site build origin stamp', () => {
  test('024/AC-005.1 accepts a stamp whose origins match the suite', () => {
    const stamp = new SiteBuildStamp(fixture());
    stamp.write(origins);
    expect(() => stamp.assertMatch(origins)).not.toThrow();
  });

  test('024/AC-005.1 binds the stamp to the compiled build', () => {
    const root = fixture();
    const stamp = new SiteBuildStamp(root);
    stamp.write(origins);
    writeFileSync(path.join(root, 'apps/site/.next/BUILD_ID'), 'different');
    expect(() => stamp.assertMatch(origins)).toThrow(/build/i);
  });

  test('024/AC-005.1 refuses a malformed stamp', () => {
    const root = fixture();
    const stamp = new SiteBuildStamp(root);
    ['null', '{"buildId":"build-id"}'].forEach((text) => {
      writeFileSync(path.join(root, 'apps/site/.next/xnu-build-origins.json'), text);
      expect(() => stamp.assertMatch(origins)).toThrow(/malformed/u);
    });
  });

  test('024/AC-005.1 refuses a missing stamp', () => {
    const stamp = new SiteBuildStamp(fixture());
    expect(() => stamp.assertMatch(origins)).toThrow(/stamp missing/u);
  });

  test('024/AC-005.1 refuses a stamp compiled for other origins', () => {
    const stamp = new SiteBuildStamp(fixture());
    stamp.write(origins);
    expect(() => stamp.assertMatch({
      ...origins,
      site: 'http://127.0.0.1:3140',
    })).toThrow(/do not match/u);
  });
});
