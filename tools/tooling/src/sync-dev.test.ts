import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'bun:test';

it('010/T-016 XNU-286 fast-forwards a promotion even when the trees already match', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'xnu-sync-'));
  const env = {
    HOME: cwd,
    PATH: process.env.PATH,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_ALLOW_PROTOCOL: 'file',
    GIT_AUTHOR_NAME: 'Release test',
    GIT_AUTHOR_EMAIL: 'release@example.test',
    GIT_COMMITTER_NAME: 'Release test',
    GIT_COMMITTER_EMAIL: 'release@example.test',
  };
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  };
  // Exercise the actual ref checks and push after SSH setup. Only local transport is allowed.
  const script = readFileSync('.circleci/sync-dev.sh', 'utf8');
  const start = script.indexOf('git fetch origin main dev');
  expect(start).toBeGreaterThan(0);
  const sync = (commit: string) => spawnSync('bash', ['-euc', script.slice(start)], {
    cwd, env: { ...env, CIRCLE_SHA1: commit }, encoding: 'utf8',
  }).status;
  const remoteDev = () => git('--git-dir=server.git', 'rev-parse', 'refs/heads/dev');
  try {
    git('init', '--bare', 'server.git');
    git('init', '-b', 'integration');
    git('remote', 'add', 'origin', path.join(cwd, 'server.git'));
    const empty = git('write-tree');
    const base = git('commit-tree', empty, '-m', 'initial');
    writeFileSync(path.join(cwd, 'release'), 'release');
    git('add', 'release');
    const tree = git('write-tree');
    const dev = git('commit-tree', tree, '-p', base, '-m', 'feature');
    const main = git('commit-tree', tree, '-p', base, '-p', dev, '-m', 'promotion');
    git('push', 'origin', `${dev}:refs/heads/dev`, `${main}:refs/heads/main`);
    expect(sync(base)).toBe(0);
    expect(remoteDev()).toBe(dev);
    expect(sync(main)).toBe(0);
    expect(remoteDev()).toBe(main);

    const ahead = git('commit-tree', tree, '-p', main, '-m', 'ahead');
    git('push', 'origin', `${ahead}:refs/heads/dev`);
    expect(sync(main)).toBe(0);
    expect(remoteDev()).toBe(ahead);
    const equivalent = git('commit-tree', tree, '-p', main, '-m', 'independent sync');
    git('push', 'origin', `${equivalent}:refs/heads/main`);
    expect(sync(equivalent)).toBe(0);
    expect(remoteDev()).toBe(ahead);
    const diverged = git('commit-tree', empty, '-p', equivalent, '-m', 'different tree');
    git('push', 'origin', `${diverged}:refs/heads/main`);
    expect(sync(diverged)).not.toBe(0);
    expect(remoteDev()).toBe(ahead);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 30_000);
