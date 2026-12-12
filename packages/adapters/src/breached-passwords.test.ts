import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { bundledBreachedPasswords, loadBreachedPasswords, sha1Hex } from './breached-passwords';

// The bundled list is the real refusal data of 002/FR-027; these tests pin both the
// loader's hygiene rules and the presence of the entries the e2e suite relies on.

describe('sha1Hex', () => {
  it('hashes like the reference implementation', () => {
    expect(sha1Hex('123456')).toBe('7c4a8d09ca3762af61e59520943dc26494f8941b');
  });
});

describe('loadBreachedPasswords', () => {
  it('keeps only well-formed hashes and sorts them', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xnu-breach-'));
    const path = join(dir, 'list.txt');
    writeFileSync(path, `${sha1Hex('zebra')}\nnot-a-hash\n${sha1Hex('apple')}\n${sha1Hex('apple')}\n`);
    const list = loadBreachedPasswords(path);
    expect(list.isBreached('apple')).toBe(true);
    expect(list.isBreached('zebra')).toBe(true);
    expect(list.isBreached('something else')).toBe(false);
  });

  it('fails start-up on an empty list', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xnu-breach-'));
    const path = join(dir, 'list.txt');
    writeFileSync(path, 'nothing usable\n');
    expect(() => loadBreachedPasswords(path)).toThrow(/no usable entries/u);
  });
});

describe('bundledBreachedPasswords', () => {
  it('lists the entries the e2e proof relies on', () => {
    const list = bundledBreachedPasswords();
    expect(list.isBreached('123456')).toBe(true);
    expect(list.isBreached('qwerty123456')).toBe(true);
  });

  it('does not list an unbroken passphrase', () => {
    const list = bundledBreachedPasswords();
    expect(list.isBreached('uma frase longa e segura')).toBe(false);
  });
});
