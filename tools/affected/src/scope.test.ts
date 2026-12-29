import { execFileSync } from 'node:child_process';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterAll, describe, expect, it,
} from 'bun:test';
import cwdGitEnv from './git-env.ts';
import ChangeScope from './scope.ts';

const all = { product: true, panel: true };
const root = mkdtempSync(path.join(tmpdir(), 'xnu-scope-'));
const git = (...args: string[]) => execFileSync('git', [
  '-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'core.hooksPath=/dev/null', ...args,
], {
  cwd: root, encoding: 'utf8', env: cwdGitEnv(), stdio: 'pipe',
});
const commit = (file: string, text = file) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
  git('add', '-A');
  git('commit', '-qm', file);
};
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('the browser jobs of a branch (026/FR-012)', () => {
  it('AC-012.1 a change of the panel alone does not start the product', () => {
    expect(ChangeScope.of([
      'infra/server/panel/client/painel.css', 'packages/ui/src/components/kit/button.tsx',
      'tools/tooling/src/server-panel.test.ts', 'specs/features/040-server-panel/tasks.md',
    ])).toEqual({ product: false, panel: true });
  });

  it('AC-012.1 a change of the product alone does not start the panel laboratory', () => {
    ['apps/site/src/app.tsx', 'packages/ui/src/index.tsx', 'packages/domain/src/load.ts',
      'e2e/schedule.spec.ts', 'playwright.config.ts', 'infra/postgres/init.sql', 'seed/catalog.json']
      .forEach((file) => expect(ChangeScope.of([file]), file).toEqual({
        product: true,
        panel: false,
      }));
  });

  it('AC-012.1 documents start no browser', () => {
    expect(ChangeScope.of(['specs/README.md', 'README.md', '.cursor/skills/a/SKILL.md']))
      .toEqual({ product: false, panel: false });
  });

  it('AC-012.2 what both use, and any unknown file, starts what may break', () => {
    ['package.json', 'bun.lock', '.bun-version', '.github/workflows/ci.yml', '.circleci/pipeline.yml',
      'tools/toolchain/runtime.cjs', 'tools/affected/src/scope.ts', 'packages/domain/src/totp.ts']
      .forEach((file) => expect(ChangeScope.of([file]), file).toEqual(all));
    expect(ChangeScope.of(['something-new/file.bin']).product).toBe(true);
    // A document inside an application is a file of the application.
    expect(ChangeScope.of(['apps/site/content/page.md']).product).toBe(true);
  });

  it('AC-012.2 reads the branch from its start, and answers everything in doubt', () => {
    git('init', '-q', '-b', 'dev');
    commit('apps/site/a.ts');
    git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
    const read = (branch?: string, base?: string) => new ChangeScope(root, branch, base).read();
    expect(read('topic')).toEqual(all);
    commit('infra/server/setup.sh');
    expect(read('topic')).toEqual({ product: false, panel: true });
    expect(read('dev')).toEqual(all);
    expect(read('main')).toEqual(all);
    expect(read(undefined)).toEqual(all);
    expect(read('topic', 'origin/missing')).toEqual(all);
    // A file that moves out of an application counts where it was.
    git('mv', 'apps/site/a.ts', 'infra/server/a.ts');
    git('commit', '-qm', 'move');
    expect(read('topic')).toEqual(all);
  });
});
