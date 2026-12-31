import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import cwdGitEnv from '../../affected/src/git-env.ts';

const script = path.resolve('infra/server/release-gate.sh');

describe('gate of a release (035/AC-005.1)', () => {
  let root = '';
  let main = '';
  let other = '';
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', env: cwdGitEnv() }).trim();
  const commit = (message: string) => {
    git('-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-q', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  /** Runs the script with a stand-in for `bun run ci:gate` that prints `answer`. */
  const run = (sha: string, answer: string, status = 0) => {
    writeFileSync(path.join(root, 'bun'), `#!/bin/sh\necho "$@" >> calls\necho "${answer}"\nexit ${status}\n`, { mode: 0o755 });
    return spawnSync('bash', [script, sha], {
      cwd: root, encoding: 'utf8', env: { ...cwdGitEnv(), PATH: `${root}:${process.env.PATH}` },
    });
  };

  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), 'xnurse-gate-'));
    git('init', '-q', '-b', 'main');
    main = commit('one');
    git('update-ref', 'refs/remotes/origin/main', commit('two'));
    git('switch', '-q', '-c', 'side');
    other = commit('three');
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('accepts a commit of main that one provider verified', () => {
    ['actions', 'circleci'].forEach((provider) => expect(run(main, provider).status).toBe(0));
    expect(readFileSync(path.join(root, 'calls'), 'utf8')).toContain(`run --silent ci:gate ${main}`);
  });

  it('refuses a commit outside main, a short one, and an unknown one', () => {
    expect(run(other, 'actions').stderr).toContain('is not on main');
    expect(run(main.slice(0, 12), 'actions').stderr).toContain('full commit SHA');
    expect(run('main', 'actions').status).toBe(1);
    expect(run('0'.repeat(40), 'actions').stderr).toContain('is not on main');
  });

  it('refuses a commit without its gates, and an answer that failed', () => {
    expect(run(main, 'none').stderr).toContain('did not all pass');
    expect(run(main, '').status).not.toBe(0);
    expect(run(main, 'actions', 1).status).not.toBe(0);
  });
});

describe('workflow of the package (035/FR-005, AC-005.2)', () => {
  type Job = {
    if?: string; needs?: string; permissions: Record<string, string>; steps: { run?: string }[];
  };
  const source = readFileSync('.github/workflows/release-package.yml', 'utf8');
  const file = YAML.parse(source) as { on: Record<string, unknown>; jobs: Record<string, Job> };

  it('starts after a green push to main, or by hand, and builds after the gate', () => {
    expect(Object.keys(file.on)).toEqual(['workflow_run', 'workflow_dispatch']);
    expect(file.on.workflow_run).toEqual({ workflows: ['CI'], types: ['completed'], branches: ['main'] });
    const condition = file.jobs.verified?.if ?? '';
    expect(condition).toStartWith("github.ref == 'refs/heads/main' &&");
    ["conclusion == 'success'", "event == 'push'", 'head_repository.full_name == github.repository']
      .forEach((part) => expect(condition).toContain(`github.event.workflow_run.${part}`));
    expect(file.jobs.verified?.steps.at(-1)?.run).toBe('bash infra/server/release-gate.sh "$COMMIT"');
    expect(file.jobs.build?.needs).toBe('verified');
    expect(file.jobs.publish?.needs).toBe('build');
  });

  it('gives no write permission to the job that runs code of the repository', () => {
    expect(file.jobs.build?.permissions).toEqual({ contents: 'read' });
    expect(JSON.stringify(file.jobs.publish)).not.toMatch(/checkout|bun /u);
  });

  it('puts the commit in no script by itself, and reads one secret, the signing key', () => {
    Object.values(file.jobs).forEach(({ steps }) => steps
      .forEach(({ run }) => expect(run ?? '').not.toContain('${{')));
    expect([...source.matchAll(/secrets\.(\w+)/gu)].map(([, name]) => name))
      .toEqual(['XNU_RELEASE_SIGNING_KEY']);
  });

  it('035/T-018 publishes the attestation that the server checks, and the server accepts only this file on main', () => {
    const publish = file.jobs.publish!.steps.at(-1)!.run!;
    const server = readFileSync('infra/server/release.sh', 'utf8');
    ['.tar.zst', '.tar.zst.sha256', '.tar.zst.sigstore.json'].forEach((ending) => {
      expect(publish).toContain(`"package/xnurse-$COMMIT${ending}"`);
    });
    // Without a key of the releases on the server, the proof is the attestation (035/FR-018).
    expect(server).toContain('"$package" "$package.sha256" "$package.$(package_proof)"');
    expect(readFileSync('infra/server/release-source.sh', 'utf8')).toContain('else echo sigstore.json; fi');
    expect(server).toContain('--signer-workflow "$repository/.github/workflows/release-package.yml"');
    expect(server).toContain('--source-ref refs/heads/main --deny-self-hosted-runners');
  });
});
