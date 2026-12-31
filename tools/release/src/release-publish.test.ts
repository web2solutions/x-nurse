import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';

const script = path.resolve('.circleci/release-publish.sh');
const commit = 'a'.repeat(40);
const archive = `xnurse-${commit}.tar.zst`;
const assets = [archive, `${archive}.sha256`, `${archive}.sig`];
const token = `github_pat_${'x'.repeat(40)}`;

// Records every call, and answers as the API would. The credential must arrive in a config file.
const CURL = `#!/usr/bin/env bash
set -u
out=/dev/null; method=GET; url=; config=
printf '%s\\n' "$*" >> "$STUB/args"
while [ $# -gt 0 ]; do
  case "$1" in
    --config) config=$2; shift ;;
    --output) out=$2; shift ;;
    --request) method=$2; shift ;;
    --write-out|--header|--data|--data-binary|--upload-file|--proto|--retry) shift ;;
    https://*) url=$1 ;;
  esac
  shift
done
cat "$config" >> "$STUB/config"
echo "$method $url" >> "$STUB/calls"
code=200
case "$method $url" in
  "GET "*/releases\\?*) cat "$STUB/drafts" > "$out" ;;
  "GET "*/releases/tags/*) code=$(cat "$STUB/existing-code"); cat "$STUB/existing-body" > "$out" ;;
  "POST https://uploads."*) code=$(cat "$STUB/upload-code"); echo '{}' > "$out" ;;
  "POST "*) code=201; echo '{"id":7}' > "$out" ;;
  "DELETE "*) code=204 ;;
  *) echo '{}' > "$out" ;;
esac
printf '%s' "$code"
`;

describe('publishing a package from CircleCI (035/FR-018)', () => {
  let root = '';
  let key = '';
  let publicKey = '';
  const stub = (name: string) => path.join(root, 'stub', name);
  const calls = () => (existsSync(stub('calls')) ? readFileSync(stub('calls'), 'utf8').trim().split('\n') : []);
  const writes = () => calls().filter((call) => !call.startsWith('GET '));
  const run = (environment: Record<string, string> = {}) => spawnSync('bash', [script, 'release'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: `${root}/bin:${process.env.PATH}`,
      TMPDIR: root,
      STUB: path.join(root, 'stub'),
      CIRCLE_SHA1: commit,
      CIRCLE_BRANCH: 'main',
      XNU_RELEASE_SIGNING_KEY: key,
      XNU_RELEASE_TOKEN: token,
      ...environment,
    },
  });

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'xnurse-publish-'));
    ['bin', 'stub', 'release', 'infra/server'].forEach((directory) => mkdirSync(path.join(root, directory), { recursive: true }));
    writeFileSync(path.join(root, 'bin/curl'), CURL, { mode: 0o755 });
    // The gate has tests of its own; this one records what it received.
    writeFileSync(path.join(root, 'infra/server/release-gate.sh'), [
      ['echo "$1 $GH_TOKEN $', '{XNU_RELEASE_SIGNING_KEY:-unset}" > "$STUB/gate"'].join(''),
      'exit "$(cat "$STUB/gate-code")"',
    ].join('\n'));
    writeFileSync(path.join(root, 'release', archive), 'package');
    writeFileSync(path.join(root, 'release', `${archive}.sha256`), `${createHash('sha256').update('package').digest('hex')}  ${archive}\n`);
    Object.entries({
      'gate-code': '0', 'existing-code': '404', 'existing-body': '{}', 'upload-code': '201', drafts: '[]',
    }).forEach(([name, value]) => writeFileSync(stub(name), value));
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'release', '-f', path.join(root, 'key')]);
    key = readFileSync(path.join(root, 'key'), 'utf8').trimEnd();
    publicKey = readFileSync(path.join(root, 'key.pub'), 'utf8').trim();
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('AC-018.1 uploads the three files to a draft, and publishes it last', () => {
    const result = run();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const api = 'https://api.github.com/repos/web2solutions/x-nurse';
    expect(calls()).toEqual([
      `GET ${api}/releases/tags/package-${commit}`,
      `GET ${api}/releases?per_page=100`,
      `POST ${api}/releases`,
      ...assets.map((name) => `POST https://uploads.github.com/repos/web2solutions/x-nurse/releases/7/assets?name=${name}`),
      `PATCH ${api}/releases/7`,
    ]);
  });

  it('AC-018.2 signs the package so that the server accepts it', () => {
    expect(run().status).toBe(0);
    const signers = path.join(root, 'signers');
    writeFileSync(signers, `xnurse-release namespaces="xnurse-package" ${publicKey}\n`);
    const verified = spawnSync('ssh-keygen', ['-Y', 'verify', '-f', signers, '-I', 'xnurse-release', '-n', 'xnurse-package', '-s', path.join(root, 'release', `${archive}.sig`)], {
      input: readFileSync(path.join(root, 'release', archive)), encoding: 'utf8',
    });
    expect(verified.status).toBe(0);
  });

  it('AC-018.6 puts no credential in an argument, in the output, or in a file that stays', () => {
    const result = run();
    const seen = `${result.stdout}${result.stderr}${readFileSync(stub('args'), 'utf8')}`;
    expect(seen).not.toContain(token);
    expect(seen).not.toContain('PRIVATE KEY');
    expect(readFileSync(stub('config'), 'utf8')).toContain(`header = "authorization: Bearer ${token}"`);
    expect(execFileSync('find', [root, '-name', 'github.curl', '-o', '-name', 'signing-key'], { encoding: 'utf8' })).toBe('');
  });

  it('asks the gate first, which never sees the signing key', () => {
    writeFileSync(stub('gate-code'), '1');
    expect(run().status).not.toBe(0);
    expect(readFileSync(stub('gate'), 'utf8').trim()).toBe(`${commit} ${token} unset`);
    expect(calls()).toEqual([]);
  });

  it('AC-018.3 refuses a branch other than main, and a missing credential', () => {
    expect(run({ CIRCLE_BRANCH: 'dev' }).status).not.toBe(0);
    expect(run({ XNU_RELEASE_SIGNING_KEY: '' }).stderr).toContain('XNU_RELEASE_SIGNING_KEY');
    expect(run({ XNU_RELEASE_TOKEN: '' }).stderr).toContain('XNU_RELEASE_TOKEN');
    expect(run({ XNU_RELEASE_TOKEN: 'a"\nurl = "x' }).stderr).toContain('not a token');
    expect(calls()).toEqual([]);
  });

  it('refuses a package that does not match its checksum, and a file too many', () => {
    writeFileSync(path.join(root, 'release', archive), 'changed');
    expect(run().status).not.toBe(0);
    writeFileSync(path.join(root, 'release', archive), 'package');
    writeFileSync(path.join(root, 'release/other'), '');
    expect(run().stderr).toContain('only the package and its checksum');
    expect(calls()).toEqual([]);
  });

  it('writes nothing when the release is already complete', () => {
    writeFileSync(stub('existing-code'), '200');
    writeFileSync(stub('existing-body'), JSON.stringify({ assets: assets.map((name) => ({ name })) }));
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('already published');
    expect(writes()).toEqual([]);
  });

  it('stops at a release without a signature, and at an answer it does not know', () => {
    writeFileSync(stub('existing-code'), '200');
    writeFileSync(stub('existing-body'), JSON.stringify({ assets: [{ name: archive }] }));
    expect(run().stderr).toContain('without its three files');
    writeFileSync(stub('existing-code'), '401');
    expect(run().stderr).toContain('401');
    expect(writes()).toEqual([]);
  });

  it('removes a draft that an earlier run left for the same commit, and no other', () => {
    writeFileSync(stub('drafts'), JSON.stringify([
      { id: 3, draft: true, tag_name: `package-${commit}` },
      { id: 4, draft: true, tag_name: 'package-other' },
      { id: 5, draft: false, tag_name: `package-${commit}` },
    ]));
    expect(run().status).toBe(0);
    expect(writes().filter((call) => call.startsWith('DELETE '))).toEqual([
      'DELETE https://api.github.com/repos/web2solutions/x-nurse/releases/3',
    ]);
    expect(writes()[0]).toStartWith('DELETE ');
  });

  it('takes the commit and the branch from CircleCI, not from a variable of the project', () => {
    expect(run({ XNU_CI_SHA: 'b'.repeat(40), XNU_CI_BRANCH: 'dev' }).status).toBe(0);
    expect(readFileSync(stub('gate'), 'utf8')).toStartWith(commit);
  });

  it('removes its draft when an upload fails', () => {
    writeFileSync(stub('upload-code'), '502');
    expect(run().status).not.toBe(0);
    expect(writes().at(-1)).toBe('DELETE https://api.github.com/repos/web2solutions/x-nurse/releases/7');
    expect(writes().join('\n')).not.toContain('PATCH');
  });
});

describe('the package from GitHub Actions (035/FR-018, T-051)', () => {
  type Item = {
    name?: string; run?: string; if?: string; env?: Record<string, string>; uses?: string;
  };
  const workflow = YAML.parse(readFileSync('.github/workflows/release-package.yml', 'utf8')) as {
    jobs: { publish: { environment?: string; steps: Item[] } };
  };
  const { publish } = workflow.jobs;
  const sign = publish.steps.find(({ name }) => name === 'Sign the package')!;
  let root = '';
  const signature = () => path.join(root, 'package', `${archive}.sig`);
  const run = (key: string, isPrivate: boolean) => spawnSync('bash', ['-euo', 'pipefail', '-c', sign.run!], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      TMPDIR: root,
      COMMIT: commit,
      XNU_RELEASE_SIGNING_KEY: key,
      PRIVATE: String(isPrivate),
    },
  });

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'xnurse-actions-'));
    mkdirSync(path.join(root, 'package'));
    writeFileSync(path.join(root, 'package', archive), 'package');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path.join(root, 'key')]);
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('AC-018.2 signs as CircleCI does, so that one public key serves both', () => {
    const result = run(readFileSync(path.join(root, 'key'), 'utf8').trimEnd(), true);
    expect(result.status, result.stderr).toBe(0);
    const signers = path.join(root, 'signers');
    writeFileSync(signers, `xnurse-release namespaces="xnurse-package" ${readFileSync(path.join(root, 'key.pub'), 'utf8')}`);
    const verified = spawnSync('ssh-keygen', ['-Y', 'verify', '-f', signers, '-I', 'xnurse-release', '-n', 'xnurse-package', '-s', signature()], { input: 'package', encoding: 'utf8' });
    expect(verified.status).toBe(0);
  });

  it('publishes without a key only while the repository is public', () => {
    expect(run('', false).status).toBe(0);
    expect(existsSync(signature())).toBe(false);
    const refused = run('', true);
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toContain('signing key');
  });

  it('AC-018.3 reads the key only in an environment, and attests only a public repository', () => {
    expect(publish.environment).toBe('x-nurse-release');
    expect(sign.env!.XNU_RELEASE_SIGNING_KEY).toContain('secrets.XNU_RELEASE_SIGNING_KEY');
    const attest = publish.steps.find(({ uses }) => uses?.startsWith('actions/attest-build-provenance@'))!;
    expect(attest.if).toContain('!github.event.repository.private');
    expect(publish.steps.at(-1)!.run).toContain('"package/xnurse-$COMMIT.tar.zst.sig"');
  });
});

describe('jobs of the package on CircleCI (035/AC-018.3, T-048)', () => {
  type Step = { run?: { command: string; environment?: Record<string, string> } };
  type Entry = string | Record<string, unknown>;
  const file = YAML.parse(readFileSync('.circleci/pipeline.yml', 'utf8')) as {
    parameters: Record<string, { default: boolean }>;
    jobs: Record<string, { steps: Step[] }>;
    workflows: { CI: { jobs: Entry[] } };
  };
  type Placed = { context?: string; requires?: string[]; filters?: unknown };
  const placed = Object.assign({}, ...file.workflows.CI.jobs
    .filter((entry) => typeof entry !== 'string')) as Record<string, Placed>;
  const commands = (job: string) => file.jobs[job]!.steps.map((step) => step.run?.command ?? '').join('\n');
  const only = 'pipeline.git.branch == "main" and pipeline.parameters.release-package';

  it('runs only on main, after the gates, and is off until the context is proven', () => {
    expect(file.parameters['release-package']!.default).toBe(false);
    expect(placed['release-build']).toEqual({ requires: ['checks', 'e2e', 'zap-baseline'], filters: only });
    expect(placed['release-publish']).toEqual({ context: 'x-nurse-release', requires: ['release-build'], filters: only });
  });

  it('gives the job that runs code of the repository no context, and the other installs none', () => {
    expect(commands('release-build')).toContain('infra/server/package.sh . "$CIRCLE_SHA1"');
    expect(commands('release-build')).not.toContain('XNU_CI_');
    expect(commands('release-publish')).toContain('CIRCLECI=false bash .circleci/bootstrap.sh');
    expect(commands('release-publish')).toContain('bash .circleci/release-publish.sh');
    expect(commands('release-publish')).not.toMatch(/bun install|bun run|package\.sh/u);
  });

  it('builds with the same public settings as GitHub Actions, and never without the Google sign-in', () => {
    const actions = YAML.parse(readFileSync('.github/workflows/release-package.yml', 'utf8')) as {
      jobs: { build: { steps: { name?: string; env?: Record<string, string> }[] } };
    };
    const expected = actions.jobs.build.steps.find(({ name }) => name === 'Build the package')!.env!;
    const build = file.jobs['release-build']!.steps.find((step) => step.run?.environment)!.run!;
    const { VITE_GOOGLE_CLIENT_ID: fromVariable, ...fixed } = expected;
    expect(fromVariable).toContain('vars.');
    expect(build.environment).toEqual(fixed);
    expect(build.command).toContain(['$', '{VITE_GOOGLE_CLIENT_ID:?'].join(''));
  });
});
