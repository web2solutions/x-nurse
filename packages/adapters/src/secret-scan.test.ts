import { execFileSync } from 'node:child_process';
import {
  mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import {
  reportTrackedSecrets,
  scanTrackedFiles,
  secretFindings,
  writeStderr,
} from './secret-scan';

// Git hooks export GIT_DIR and GIT_INDEX_FILE. A child git that inherits them
// writes to the repository running the hook, not to the temporary one.
function git(root: string, args: string[]): void {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  execFileSync('git', args, { cwd: root, env, stdio: 'ignore' });
}

function temporaryRepository(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'x-nurse-scan-'));
  git(root, ['init', '-q']);
  return root;
}

describe('secret scan', () => {
  const savedGitDir = process.env.GIT_DIR;

  afterEach(() => {
    if (savedGitDir === undefined) {
      delete process.env.GIT_DIR;
    } else {
      process.env.GIT_DIR = savedGitDir;
    }
  });

  it('flags a private key', () => {
    const text = `-----BEGIN ${'PRIVATE KEY'}-----\nYWJj\n-----END ${'PRIVATE KEY'}-----`;

    expect(secretFindings(text)).toContain('private-key');
  });

  it('is clean on the tracked repository', () => {
    const root = new URL('../../../', import.meta.url);
    expect(scanTrackedFiles(root)).toEqual([]);
    expect(reportTrackedSecrets(root, () => undefined)).toBe(0);
    writeStderr('');
  });

  it('skips a tracked file deleted from the working tree', () => {
    const root = temporaryRepository();
    writeFileSync(path.join(root, 'gone.txt'), 'plain');
    git(root, ['add', 'gone.txt']);
    rmSync(path.join(root, 'gone.txt'));

    expect(scanTrackedFiles(pathToFileURL(`${root}/`))).toEqual([]);
  });

  it('reads no text from a tracked link to a folder, and still reads the folder', () => {
    const root = temporaryRepository();
    mkdirSync(path.join(root, 'real'));
    writeFileSync(path.join(root, 'real', 'leak.txt'), `ghp_${'a'.repeat(36)}`);
    symlinkSync('real', path.join(root, 'link'));
    git(root, ['add', '.']);
    expect(scanTrackedFiles(pathToFileURL(`${root}/`))).toEqual(['real/leak.txt: github-token']);
  });

  it('names the tracked file that holds a live key', () => {
    const root = temporaryRepository();
    const key = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    writeFileSync(path.join(root, 'leak.txt'), key);
    git(root, ['add', 'leak.txt']);
    const written: string[] = [];

    const code = reportTrackedSecrets(pathToFileURL(`${root}/`), (text) => {
      written.push(text);
    });

    expect(code).toBe(1);
    expect(written).toEqual(['leak.txt: aws-access-key\n']);
  });

  it('scans the repository at root even when a hook exported GIT_DIR', () => {
    const hookRepository = temporaryRepository();
    const scanned = temporaryRepository();
    writeFileSync(path.join(scanned, 'leak.txt'), ['AKIA', 'IOSFODNN7EXAMPLE'].join(''));
    git(scanned, ['add', 'leak.txt']);
    process.env.GIT_DIR = path.join(hookRepository, '.git');

    expect(scanTrackedFiles(pathToFileURL(`${scanned}/`))).toEqual(['leak.txt: aws-access-key']);
  });
});
