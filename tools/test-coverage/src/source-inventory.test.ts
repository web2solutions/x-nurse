import {
  afterEach, describe, expect, test,
} from 'bun:test';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import CoveragePolicy from './coverage-policy.ts';
import { SourceInventory } from './source-inventory.ts';

const directories: string[] = [];

function fixture(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-024-inventory-'));
  directories.push(root);
  return root;
}

function write(root: string, relative: string, content: string): void {
  const file = path.join(root, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

afterEach(() => directories.splice(0).forEach((directory) => {
  rmSync(directory, { recursive: true, force: true });
}));

describe('024 coverage inventory', () => {
  test('024/AC-006.1 includes executable product front-end TypeScript and TSX', () => {
    const root = fixture();
    write(root, 'packages/domain/src/seen.ts', 'export const seen = 1;\n');
    write(root, 'apps/web/src/page.tsx', 'export function Page() { return null; }\n');
    write(root, 'apps/site/src/home.ts', 'export const home = 1;\n');
    write(root, 'apps/backoffice-web/src/office.tsx', 'export function Office() { return null; }\n');
    write(root, 'apps/web/src/page.test.tsx', 'export const ignored = 1;\n');
    const manifest = new SourceInventory(root).collect();
    expect(manifest.executable).toEqual([
      'apps/backoffice-web/src/office.tsx',
      'apps/site/src/home.ts',
      'apps/web/src/page.tsx',
      'packages/domain/src/seen.ts',
    ]);
  });

  test.each(['web', 'site', 'backoffice-web'])(
    '024/T-003 024/AC-006.1 024/AC-006.2 rejects missing or uncovered TSX under apps/%s',
    (app) => {
      const root = fixture();
      const page = `apps/${app}/src/nested/page.tsx`;
      const helper = `apps/${app}/src/data.ts`;
      const types = `apps/${app}/src/contracts.tsx`;
      const report = 'coverage/lcov.info';
      const file = path.join(root, report);
      write(root, page, 'export const Page = () => <main />;');
      write(root, helper, 'export const path = "/";');
      write(root, types, 'export type Props = { name: string };');
      write(root, `apps/${app}/src/nested/page.test.tsx`, 'throw new Error();');
      const first = `SF:${helper}\nDA:1,1\nLF:1\nLH:1\nend_of_record\n`;
      const policy = new CoveragePolicy(root);
      write(root, report, first);
      expect(() => policy.check(file)).toThrow(`omits executable source: ${page}`);
      write(root, report, `${first}SF:${page}\nDA:1,0\nLF:1\nLH:0\nend_of_record\n`);
      expect(() => policy.check(file)).toThrow('below 99%: 1/2');
      write(root, report, `${first}SF:${page}\nDA:1,1\nLF:1\nLH:1\nend_of_record\n`);
      expect(policy.check(file)).toMatchObject({
        executable: [helper, page], typeOnly: [types], total: 2, covered: 2,
      });
    },
  );

  test('024/AC-007.1 keeps prototype front ends in the inventory', () => {
    const root = fixture();
    write(root, 'apps/client/src/account.ts', 'export const account = 1;\n');
    write(root, 'apps/backoffice/src/office.ts', 'export const office = 1;\n');
    write(root, 'apps/model/src/model.ts', 'export const model = 1;\n');
    const manifest = new SourceInventory(root).collect();
    expect(manifest.executable).toEqual([
      'apps/backoffice/src/office.ts',
      'apps/client/src/account.ts',
      'apps/model/src/model.ts',
    ]);
  });

  test('024/AC-006.1 names product front ends on the current tree', () => {
    const manifest = new SourceInventory(process.cwd()).collect();
    expect(manifest.executable.some((file) => file.startsWith('apps/web/src/') && file.endsWith('.tsx'))).toBe(true);
    expect(manifest.executable.some((file) => file.startsWith('apps/site/src/'))).toBe(true);
    expect(manifest.executable.some((file) => file.startsWith('apps/backoffice-web/src/'))).toBe(true);
    expect(manifest.executable.some((file) => file.startsWith('apps/client/src/'))).toBe(true);
    expect(manifest.executable.some((file) => file.startsWith('apps/backoffice/src/'))).toBe(true);
    expect(manifest.executable.some((file) => file.startsWith('apps/model/src/'))).toBe(true);
  });
});
