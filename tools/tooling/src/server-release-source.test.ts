import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'bun:test';

// 035/FR-018 (T-045, T-046, decision 0088): the functions that release.sh, update.sh, and
// settings.sh use to check a package and to read a private repository.
const library = path.resolve('infra/server/release-source.sh');
const read = (file: string) => readFileSync(path.join('infra/server', file), 'utf8');
const commit = 'a'.repeat(40);
const token = `github_pat_${'t'.repeat(40)}`;

let dir = '';
const at = (name: string) => path.join(dir, name);

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'release-source-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs a line of shell with the library, its files in `dir`, and the programs of `dir` first. */
const shell = (line: string, input = '') => spawnSync('bash', ['-c', `set -euo pipefail; . "${library}"; ${line}`], {
  encoding: 'utf8',
  input,
  env: {
    PATH: `${dir}:${process.env.PATH ?? ''}`,
    HOME: dir,
    token_file: at('github.curl'),
    signers_file: at('release.signers'),
  },
});

const newKey = (name: string) => {
  spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', at(name)]);
  return readFileSync(at(`${name}.pub`), 'utf8');
};
const sign = (key: string, file: string, namespace = 'xnurse-package') => spawnSync(
  'ssh-keygen',
  ['-Y', 'sign', '-n', namespace, '-f', at(key), file],
);

describe('035/AC-018.2 the signature of a package', () => {
  let pack = '';
  beforeEach(() => {
    pack = at('package.tar.zst');
    writeFileSync(pack, 'the package');
    expect(shell('keep_signers', newKey('release')).status).toBe(0);
  });

  it('accepts a package signed with the release key', () => {
    sign('release', pack);
    expect(shell(`signed_package "${pack}"`).status).toBe(0);
  });

  it('refuses a package that changed, one of another key, one for another use, and one without', () => {
    expect(shell(`signed_package "${pack}"`).status).not.toBe(0);
    sign('release', pack);
    writeFileSync(pack, 'the package, changed');
    expect(shell(`signed_package "${pack}"`).status).not.toBe(0);
    rmSync(`${pack}.sig`);
    newKey('other');
    sign('other', pack);
    expect(shell(`signed_package "${pack}"`).status).not.toBe(0);
    rmSync(`${pack}.sig`);
    sign('release', pack, 'file');
    expect(shell(`signed_package "${pack}"`).status).not.toBe(0);
  });

  it('asks for the SSH signature only when the administrator put a key', () => {
    expect(shell('package_proof').stdout.trim()).toBe('sig');
    rmSync(at('release.signers'));
    expect(shell('package_proof').stdout.trim()).toBe('sigstore.json');
  });

  it('refuses what is not one public key, and keeps the former one', () => {
    const before = readFileSync(at('release.signers'), 'utf8');
    ['', 'not a key', `${newKey('one')}${newKey('two')}`, readFileSync(at('one'), 'utf8')]
      .forEach((input) => expect(shell('keep_signers', input).status).not.toBe(0));
    expect(readFileSync(at('release.signers'), 'utf8')).toBe(before);
  });
});

describe('035/AC-018.6 the token of the server', () => {
  /** A `curl` that keeps its arguments and answers as GitHub would. */
  const standIn = () => {
    writeFileSync(at('curl'), `#!/bin/sh
printf '%s\\n' "$*" >> "${at('asked')}"
case "$*" in
  */git/ref/heads/main*) echo '{"object":{"sha":"${commit}"}}' ;;
  */releases/tags/*) echo '{"assets":[{"name":"file.sig","url":"https://api.github.com/assets/7"}]}' ;;
  */assets/7*) out=''; while [ $# -gt 0 ]; do [ "$1" = --output ] && out="$2"; shift; done; echo signature > "$out" ;;
  *) echo downloaded ;;
esac
`);
    chmodSync(at('curl'), 0o755);
  };
  const asked = () => readFileSync(at('asked'), 'utf8');

  beforeEach(standIn);

  it('keeps the token in a file that only its owner reads, and prints it nowhere', () => {
    const kept = shell('keep_token', `${token}\n`);
    expect(kept.status).toBe(0);
    expect(`${kept.stdout}${kept.stderr}`).not.toContain(token);
    expect(statSync(at('github.curl')).mode % 0o1000).toBe(0o600);
    expect(readFileSync(at('github.curl'), 'utf8')).toBe(`header = "authorization: Bearer ${token}"\n`);
  });

  it('refuses what is not a token', () => {
    ['', 'two words', `${token}"\nurl = "https://example.com`, 'short'].forEach((input) => {
      expect(shell('keep_token', input).status).not.toBe(0);
    });
    expect(existsSync(at('github.curl'))).toBe(false);
  });

  it('035/AC-018.1 reads main and a file of a release through the API, without the token in an argument', () => {
    shell('keep_token', token);
    expect(shell('main_commit owner/name').stdout.trim()).toBe(commit);
    expect(shell(`published owner/name ${commit} file.sig`).status).toBe(0);
    expect(shell(`published owner/name ${commit} other.sig`).status).not.toBe(0);
    expect(shell(`fetch_asset owner/name ${commit} file.sig "${at('got')}"`).status).toBe(0);
    expect(readFileSync(at('got'), 'utf8').trim()).toBe('signature');
    expect(asked()).toContain(`--config ${at('github.curl')}`);
    expect(asked()).not.toContain(token);
    expect(asked()).not.toContain('--location-trusted');
  });

  it('reads a public repository as before, with no credential', () => {
    expect(shell(`fetch_asset owner/name ${commit} file.sig "${at('got')}"`).status).toBe(0);
    expect(asked()).toContain(`https://github.com/owner/name/releases/download/package-${commit}/file.sig`);
    expect(asked()).not.toContain('--config');
  });
});

describe('035/FR-018 the scripts of the server', () => {
  it('install the library, and use it to check, to read, and to keep the two values', () => {
    expect(read('setup.sh')).toContain('release-source');
    ['release.sh', 'update.sh', 'settings.sh'].forEach((file) => {
      expect(read(file), file).toContain('release-source.sh');
    });
    expect(read('release.sh')).toContain('signed_package');
    expect(read('settings.sh')).toMatch(/release-key\) keep_signers/u);
    expect(read('settings.sh')).toMatch(/github-token\) keep_token/u);
  });
});
