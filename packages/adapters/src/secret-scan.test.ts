import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  reportTrackedSecrets,
  scanTrackedFiles,
  secretFindings,
  writeStderr,
} from './secret-scan';

describe('secret scan', () => {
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
    const root = mkdtempSync(path.join(tmpdir(), 'x-nurse-scan-'));
    execFileSync('git', ['init'], { cwd: root });
    writeFileSync(path.join(root, 'gone.txt'), 'plain');
    execFileSync('git', ['add', 'gone.txt'], { cwd: root });
    rmSync(path.join(root, 'gone.txt'));

    expect(scanTrackedFiles(pathToFileURL(`${root}/`))).toEqual([]);
  });

  it('names the tracked file that holds a live key', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'x-nurse-scan-'));
    const key = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    execFileSync('git', ['init'], { cwd: root });
    writeFileSync(path.join(root, 'leak.txt'), key);
    execFileSync('git', ['add', 'leak.txt'], { cwd: root });
    const written: string[] = [];

    const code = reportTrackedSecrets(pathToFileURL(`${root}/`), (text) => {
      written.push(text);
    });

    expect(code).toBe(1);
    expect(written).toEqual(['leak.txt: aws-access-key\n']);
  });
});
