import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import ErrorScanner from './error-scanner.ts';
import ExportedFunctionScanner from './exported-function-scanner.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const depcruise = path.join(root, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const config = path.join(root, '.dependency-cruiser.cjs');

type Violation = { rule: { name: string }; from: string; to: string };

function violations(cwd: string, targets: string[]): string[] {
  let output: string;
  try {
    output = execFileSync(process.execPath, [depcruise, ...targets, '--config', config, '--output-type', 'json'], {
      cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    output = (error as { stdout: string }).stdout;
  }
  const result = JSON.parse(output) as { summary: { violations: Violation[] } };
  return result.summary.violations
    .map((v) => `${v.rule.name}: ${v.from} -> ${v.to}`)
    .sort();
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

describe('architecture (decision 0005, constitution XI, XNU-37)', () => {
  it('fails on a planted layer violation', () => {
    const planted = path.join(root, 'tools/architecture/fixtures/planted');
    expect(violations(planted, ['apps', 'packages'])).toEqual([
      'domain-imports-nothing: packages/domain/src/rule.ts -> packages/adapters/src/store.ts',
      'frontends-use-contracts-only: apps/web/src/page.ts -> packages/domain/src/rule.ts',
      'modules-do-not-know-the-server: apps/api/src/modules/health-module.ts -> apps/api/src/server.ts',
      'no-test-database-in-production: packages/adapters/src/runtime.ts -> packages/adapters/src/dry-run-database.ts',
      'server-knows-no-controller: apps/api/src/server.ts -> apps/api/src/health-controller.ts',
    ]);
  });

  it('has no layer violation outside the known list, and the known list has no stale entry', async () => {
    const found = violations(root, ['apps', 'packages', 'tools']);
    expect(`${JSON.stringify(found, null, 2)}\n`)
      .toBe(readFileSync(path.join(root, 'tools/architecture/known-violations.json'), 'utf8'));
  }, 120_000);

  it('imports Elysia only in ElysiaServer (decision 0059, T-033)', () => {
    const importers = ['apps', 'packages']
      .flatMap((group) => readdirSync(path.join(root, group)).map((name) => path.join(root, group, name, 'src')))
      .filter((directory) => existsSync(directory))
      .flatMap(sourceFiles)
      .filter((file) => /(?:from|import\(?|require\()\s*['"]elysia(?:\/[^'"]*)?['"]/u.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(root, file));
    expect(importers).toEqual(['apps/api/src/elysia-server.ts']);
  });

  it('keeps no function of the former host in the API (035/FR-010, T-034)', () => {
    const api = path.join(root, 'apps/api');
    ['api', 'public', 'vercel.json'].forEach((name) => {
      expect(existsSync(path.join(api, name))).toBe(false);
    });
    const former = sourceFiles(path.join(api, 'src'))
      .filter((file) => /vercel|preview-?server|mode: 'preview'|APP_ENV [!=]== 'preview'/iu.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(root, file));
    expect(former).toEqual([]);
  });

  it('imports no seed in the API: the release does it before the start (035/FR-004, T-035)', () => {
    const importers = sourceFiles(path.join(root, 'apps/api/src'))
      .filter((file) => /Import(?:Guides|Glossary|Programs|Foods)Cli|SeedFile\b|GUIDE_SEED/u.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(root, file));
    expect(importers).toEqual([]);
  });

  it('gives a kind to every error, and lets no error end in silence (038/AC-001.1, AC-009.1)', () => {
    const scanner = new ErrorScanner();
    // The base class itself, the database of the tests, and the stores of the tests.
    const apart = /backend-error\.ts$|dry-run-database\.ts$|training-fakes/u;
    const files = ['apps/api/src', 'packages/domain/src', 'packages/application/src', 'packages/adapters/src']
      .flatMap((layer) => sourceFiles(path.join(root, layer))).filter((file) => !apart.test(file));
    expect(files.length).toBeGreaterThan(300);
    const found = files.flatMap((file) => {
      const { plain, silent } = scanner.scan(file, readFileSync(file, 'utf8'));
      const name = path.relative(root, file);
      return [
        ...plain.map((line) => `${name}:${line} throws an error without a kind`),
        ...silent.map((line) => `${name}:${line} hides an error: report it, or write "Expected: <why>"`),
      ];
    });
    expect(found).toEqual([]);
  });

  it('has no exported function in the core layers outside the known list', async () => {
    const scanner = new ExportedFunctionScanner();
    const found: Record<string, string[]> = {};
    ['packages/domain/src', 'packages/application/src', 'packages/adapters/src']
      .map((layer) => path.join(root, layer))
      .filter((layer) => existsSync(layer))
      .flatMap(sourceFiles)
      .sort()
      .forEach((file) => {
        const names = scanner.scan(file, readFileSync(file, 'utf8'));
        if (names.length > 0) {
          found[path.relative(root, file)] = names;
        }
      });
    expect(`${JSON.stringify(found, null, 2)}\n`)
      .toBe(readFileSync(path.join(root, 'tools/architecture/known-exported-functions.json'), 'utf8'));
  });
});
