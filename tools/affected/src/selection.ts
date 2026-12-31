import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import cwdGitEnv from './git-env.ts';
import SeedTests from './seed-tests.ts';

const BASE = 'origin/dev';
const SHA = 'd94eb41b6a01c77b4d24027ca303bf562d43e3f9';
const TEST = /^(apps|packages|tools|infra)\/(?!(?:[^/]+\/)*(?:dist|node_modules)\/).+\.test\.tsx?$/u;
const SOURCE = /^(apps|packages)\/[^/]+\/src\/.+\.tsx?$/u;
const FRONT_END = /^apps\/(web|site|backoffice-web)\/src\//u;
const MODEL_READER = 'apps/model/src/read-schemas.test.ts';
const DIRECTORY_READERS = new Map([
  [MODEL_READER, /^apps\/model\//u],
  ['apps/client/src/shell.test.ts', /^(apps\/client|packages)\//u],
  ['apps/backoffice/src/origin.test.ts', /^(apps\/backoffice|packages)\//u],
  ['apps/site/src/site-pages.test.ts', /^(apps\/site|packages)\//u],
  ['tools/architecture/src/architecture.test.ts', SOURCE],
]);
const TOOLCHAIN = path.resolve(import.meta.dir, '../../toolchain/runtime.cjs');
const PACKAGE = path.resolve(import.meta.dir, '../../../node_modules/bun-affected');

export default class Selection {
  constructor(private readonly root: string, private readonly timeout = 15_000) {}

  private output(command: string, args: string[]): string {
    return execFileSync(command, args, {
      cwd: this.root,
      encoding: 'utf8',
      timeout: this.timeout,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...cwdGitEnv(), GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  }

  private git(...args: string[]): string {
    return this.output('git', args);
  }

  inventory(revision?: string): string[] {
    const output = revision === undefined
      ? this.git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
      : this.git('ls-tree', '-r', '--name-only', '-z', revision, '--', 'apps', 'packages', 'tools', 'infra');
    return output.split('\0').filter((file) => TEST.test(file));
  }

  /** 026/FR-014. What the verification of a commit runs: everything but the tests of the seeds. */
  verified(revision?: string): string[] {
    return this.inventory(revision).filter((file) => !SeedTests.unit(file));
  }

  private safe(file: string, removed = false): boolean {
    return /^[\w./@+-]+$/u.test(file) && !file.split('/').some((part) => !part || part.startsWith('.'))
      && (removed ? TEST.test(file) && !existsSync(path.join(this.root, file))
        : realpathSync(path.join(this.root, file)) === path.join(realpathSync(this.root), file));
  }

  private pinned(): boolean {
    const config = ['ts', 'mts', 'js', 'mjs'].some((ext) => existsSync(path.join(this.root, `bun-affected.config.${ext}`)));
    if (config) return false;
    const manifest: unknown = JSON.parse(readFileSync(path.join(this.root, 'package.json'), 'utf8'));
    return Selection.record(manifest) && Selection.record(manifest.devDependencies)
      && manifest.devDependencies['bun-affected'] === `github:alexgorbatchev/bun-affected#${SHA}`
      && readFileSync(path.join(PACKAGE, '.bun-tag'), 'utf8').trim() === `alexgorbatchev-bun-affected-${SHA.slice(0, 7)}`;
  }

  /** An empty selection always requests normal full discovery. */
  files(mode: 'local' | 'ci' = 'local'): string[] {
    try {
      if (!this.pinned()) return [];
      const base = this.git('rev-parse', '--verify', 'refs/remotes/origin/dev');
      const tip = this.git('ls-remote', '--exit-code', 'origin', 'refs/heads/dev').split('\t')[0];
      if (tip !== base) return [];
      const merge = this.git('merge-base', BASE, 'HEAD');
      const changes = new Set([
        ...this.git('diff', '--name-only', '--no-renames', '-z', merge).split('\0'),
        ...this.git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
      ].filter(Boolean));
      const paths = [...changes];
      // Only scheduling a full CI run can ignore a proven removal of a test.
      const removed = new Set(mode === 'ci' ? this.git('diff', '--diff-filter=D', '--name-only', '--no-renames', '-z', merge).split('\0').filter(Boolean) : []);
      if (!paths.length || !paths.every((file) => (TEST.test(file) || SOURCE.test(file))
        && !file.startsWith('packages/fixtures/') && !file.startsWith('tools/seed/')
        && this.safe(file, removed.has(file)))) return [];
      const json = this.output(process.execPath, [
        '--no-env-file', '--no-orphans', '--preload', TOOLCHAIN,
        path.join(PACKAGE, 'src/cli.ts'), 'list', '--mode', 'imports', '--base', BASE, '--json',
      ]);
      return this.validate(JSON.parse(json), base, merge, paths, removed);
    } catch {
      // A failed Git lookup, parser, timeout or invalid path must never suppress tests.
      return [];
    }
  }

  private static record(input: unknown): input is Record<string, unknown> {
    return !!input && typeof input === 'object' && !Array.isArray(input);
  }

  validate(
    input: unknown,
    base: string,
    merge: string,
    changes: string[],
    removed = new Set<string>(),
  ): string[] {
    const tests = new Set(this.inventory());
    if (!Selection.record(input) || input.version !== 1 || input.mode !== 'imports'
      || input.base !== BASE || input.baseCommit !== base || input.comparedWith !== merge
      || input.total !== tests.size || input.map !== null
      || !Array.isArray(input.deleted) || input.deleted.length !== removed.size
      || new Set(input.deleted).size !== removed.size
      || !input.deleted.every((file) => removed.has(file) && !tests.has(file))
      || ![input.everything, input.fallbacks]
        .every((v) => Array.isArray(v) && !v.length)
      || !Array.isArray(input.changed) || input.changed.length !== changes.length
      || new Set(input.changed).size !== changes.length
      || !input.changed.every((file) => changes.includes(file))
      || !Array.isArray(input.files) || input.files.length !== input.selected
      || !input.files.length) return [];

    const selected = new Set<string>();
    const explained = new Set<string>();
    const valid = input.files.every((item: unknown) => {
      if (!Selection.record(item) || typeof item.file !== 'string' || !tests.has(item.file)
        || selected.has(item.file) || !this.safe(item.file) || !Array.isArray(item.reasons)
        || !item.reasons.length
        || !item.reasons.every((file) => changes.includes(file))) return false;
      selected.add(item.file);
      item.reasons.forEach((file: string) => explained.add(file));
      return true;
    });
    if (!valid || changes.some((file) => !removed.has(file) && (
      !explained.has(file) || (TEST.test(file) && !selected.has(file))
    ))) return [];

    // Directory scans and the UI harness load modules without static import edges.
    tests.forEach((file) => {
      const scope = DIRECTORY_READERS.get(file);
      // Only the schema reader scans the test files themselves.
      if (scope && changes.some((name) => scope.test(name)
        && (file === MODEL_READER || !TEST.test(name)))) selected.add(file);
      if (file.endsWith('/front-end-coverage.test.ts') && changes.some((name) => (
        name.startsWith('packages/') || name.startsWith('apps/api/')
        || FRONT_END.exec(name)?.[0] === FRONT_END.exec(file)?.[0]
      ))) selected.add(file);
    });
    return [...selected].every((file) => this.safe(file)) ? [...selected] : [];
  }
}
