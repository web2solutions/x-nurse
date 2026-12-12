import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import DenyListGuard from './deny-list-guard.ts';

/*
 * 006/T-013: tests for DenyListGuard (FR-009, AC-009.1). The term below is
 * invented for the tests only — plan 006 §6: no confidential term ever appears
 * in code, tests, or fixtures. The guard names the matched field and never the
 * term, in results and in errors.
 */
const TERM = 'zz-test-only-deny-term-7f4c';

describe('DenyListGuard (006/T-013, FR-009, AC-009.1)', () => {
  it('names the field that contains the term, never the term', () => {
    const guard = new DenyListGuard([TERM]);
    const hits = guard.fields([
      { name: 'summaryEn', text: 'A reliable peptide.' },
      { name: 'descriptionPt', text: `Contém ${TERM} no texto.` },
    ]);
    expect(hits).toEqual([{ field: 'descriptionPt' }]);
    expect(JSON.stringify(hits)).not.toContain(TERM);
  });

  it('matches case-insensitively', () => {
    const guard = new DenyListGuard([TERM]);
    const upper = TERM.toUpperCase();
    const hits = guard.fields([{ name: 'summaryEn', text: `also ${upper} here` }]);
    expect(hits).toEqual([{ field: 'summaryEn' }]);
  });

  it('names every field that contains a term', () => {
    const guard = new DenyListGuard([TERM]);
    const hits = guard.fields([
      { name: 'summaryEn', text: `first ${TERM}` },
      { name: 'descriptionEn', text: 'clean text' },
      { name: 'descriptionPt', text: `second ${TERM}` },
    ]);
    expect(hits).toEqual([{ field: 'summaryEn' }, { field: 'descriptionPt' }]);
    expect(JSON.stringify(hits)).not.toContain(TERM);
  });

  it('returns no hits for a clean record', () => {
    const guard = new DenyListGuard([TERM]);
    const hits = guard.fields([
      { name: 'summaryEn', text: 'BPC-157, 5 mg vial.' },
      { name: 'summaryPt', text: 'Frasco de 5 mg.' },
    ]);
    expect(hits).toEqual([]);
  });

  it('refuses an empty term list instead of matching nothing', () => {
    expect(() => new DenyListGuard([])).toThrow(/deny list is empty/);
  });

  describe('fromFile (006/T-014)', () => {
    let dir: string;

    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), 'deny-list-'));
    });

    afterAll(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it('loads a UTF-8 file with one entry per line, trimming and skipping blanks', async () => {
      const path = join(dir, 'list.txt');
      await writeFile(path, `${TERM}\n\n  ${TERM.toUpperCase()}  \n`, 'utf8');
      const guard = await DenyListGuard.fromFile(path);
      const hits = guard.fields([{ name: 'summaryEn', text: `has ${TERM}` }]);
      expect(hits).toEqual([{ field: 'summaryEn' }]);
    });

    it('throws on an empty file and the message names no term', async () => {
      const path = join(dir, 'empty.txt');
      await writeFile(path, '\n  \n', 'utf8');
      await expect(DenyListGuard.fromFile(path)).rejects.toThrow(/deny list is empty/);
    });
  });

  describe('fromEnv reading SEED_DENY_LIST_PATH (006/T-014)', () => {
    let dir: string;

    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), 'deny-list-env-'));
    });

    afterAll(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it('loads the list from the path in SEED_DENY_LIST_PATH', async () => {
      const path = join(dir, 'list.txt');
      await writeFile(path, `${TERM}\n`, 'utf8');
      const guard = await DenyListGuard.fromEnv({ SEED_DENY_LIST_PATH: path });
      const hits = guard.fields([{ name: 'summaryEn', text: `has ${TERM}` }]);
      expect(hits).toEqual([{ field: 'summaryEn' }]);
    });

    it('fails closed when SEED_DENY_LIST_PATH is not set', async () => {
      await expect(DenyListGuard.fromEnv({})).rejects.toThrow(/SEED_DENY_LIST_PATH/);
    });

    it('fails closed when the file is unreadable', async () => {
      await expect(
        DenyListGuard.fromEnv({ SEED_DENY_LIST_PATH: join(dir, 'missing.txt') }),
      ).rejects.toThrow(/unreadable/);
    });

    it('fails closed when the file holds no usable term', async () => {
      const path = join(dir, 'blank.txt');
      await writeFile(path, '\n', 'utf8');
      await expect(
        DenyListGuard.fromEnv({ SEED_DENY_LIST_PATH: path }),
      ).rejects.toThrow(/deny list is empty/);
    });

    it('never prints a term in load errors', async () => {
      const path = join(dir, 'terms.txt');
      await writeFile(path, `${TERM}\n`, 'utf8');
      let message = '';
      try {
        await DenyListGuard.fromEnv({ SEED_DENY_LIST_PATH: join(dir, 'nope.txt') });
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }
      expect(message).not.toContain(TERM);
    });
  });
});
