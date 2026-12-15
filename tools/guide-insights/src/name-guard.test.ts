import {
  mkdtempSync, mkdirSync, rmSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import { blockStrings, loadNameGuard } from './name-guard.ts';

const homes: string[] = [];

function home(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'guide-insights-guard-'));
  homes.push(dir);
  return dir;
}

afterEach(() => {
  homes.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe('loadNameGuard', () => {
  it('reads inline patterns from NAME_GUARD_PATTERNS', () => {
    const guard = loadNameGuard({ NAME_GUARD_PATTERNS: 'Loja X, Marca Y' }, home());
    expect(guard?.denied('compre na loja x')).toBe(true);
    expect(guard?.denied('texto neutro')).toBe(false);
  });

  it('reads patterns from NAME_GUARD_FILE', () => {
    const dir = home();
    const file = path.join(dir, 'guard.txt');
    writeFileSync(file, 'loja x\n\nmarca y\n');
    const guard = loadNameGuard({ NAME_GUARD_FILE: file }, dir);
    expect(guard?.denied('MARCA Y em promoção')).toBe(true);
  });

  it('falls back to ~/.config/x-nurse/name-guard', () => {
    const dir = home();
    mkdirSync(path.join(dir, '.config/x-nurse'), { recursive: true });
    writeFileSync(path.join(dir, '.config/x-nurse/name-guard'), 'loja x\n');
    const guard = loadNameGuard({}, dir);
    expect(guard?.denied('Loja X')).toBe(true);
  });

  it('returns undefined when no list exists', () => {
    expect(loadNameGuard({}, home())).toBeUndefined();
  });
});

describe('blockStrings', () => {
  it('walks every string with its dotted path', () => {
    expect(blockStrings({
      pk: { ref: 'Bula 2024' },
      trials: [{ name: 'STEP 1', arms: [{ dose: '2,4 mg' }] }],
      n: 3,
      empty: null,
    }, 'slug')).toEqual([
      ['slug.pk.ref', 'Bula 2024'],
      ['slug.trials[0].name', 'STEP 1'],
      ['slug.trials[0].arms[0].dose', '2,4 mg'],
    ]);
  });

  it('handles a bare string at the root', () => {
    expect(blockStrings('solto')).toEqual([['', 'solto']]);
  });
});
