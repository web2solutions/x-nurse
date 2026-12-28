import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';

type Manifest = {
  name: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

const root = path.resolve(import.meta.dir, '../../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
// A release runs the seed too (release.sh, `migrate`).
const files = execFileSync('git', ['ls-files', 'apps', 'packages', 'tools/seed'], { cwd: root, encoding: 'utf8' })
  .split('\n');
const source = /^(?:apps|packages|tools)\/[^/]+\/src\/.*\.tsx?$/u;
const proof = /\.(?:test|d)\.tsx?$/u;
/** Runs PostgreSQL inside a program of development, and no program of the product loads it. */
const development = new Set(['packages/adapters/src/dry-run-database.ts @electric-sql/pglite']);

/** The package that an import names, or null for a file, and for a module of the runtime. */
const packageOf = (name: string) => {
  if (/^(?:[./#]|node:|bun(?::|$))/u.test(name) || name.startsWith('@/')) return null;
  return name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/');
};

describe('035/FR-005 — a package of production has what its programs import', () => {
  const folders = files.filter((file) => /^(?:apps|packages|tools)\/[^/]+\/package\.json$/u.test(file))
    .map((file) => path.dirname(file));

  test.each(folders)('%s declares each package that it loads', (folder) => {
    const manifest = JSON.parse(read(`${folder}/package.json`)) as Manifest;
    const declared = new Set([
      manifest.name,
      ...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {}),
    ]);
    const missing = files
      .filter((file) => file.startsWith(`${folder}/`) && source.test(file) && !proof.test(file))
      .flatMap((file) => {
        // The imports of types leave with the types, so they need nothing in production.
        const loader = file.endsWith('x') ? 'tsx' : 'ts';
        return new Bun.Transpiler({ loader }).scanImports(read(file))
          .map(({ path: name }) => packageOf(name))
          .filter((name) => name !== null && !declared.has(name))
          .map((name) => `${file} ${name}`);
      })
      .filter((line) => !development.has(line));
    expect(missing).toEqual([]);
  });
});
