import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import stillMark, { stillInputs } from './still-inputs.ts';

const root = join(import.meta.dir, '../../..');
const drawn = JSON.parse(readFileSync(join(root, 'apps/site/src/assets/home-bench.json'), 'utf8')) as {
  mark: string; spots: Record<string, [number, number]>;
};

describe('the stills of the home scene (005/FR-051, decision 0085)', () => {
  it('were drawn from the scene as it is now; otherwise run `bun run home:stills`', () => {
    expect(stillInputs.every((file) => existsSync(join(root, file)))).toBe(true);
    expect(drawn.mark).toBe(stillMark(root));
  });

  it('are light and place every label inside the picture (005/NFR-015)', () => {
    const files = ['eat', 'take', 'train'].flatMap((act) => ['dark', 'light'].map((mode) => (
      join(root, `apps/site/public/home/bench-${act}-${mode}.webp`))));
    files.forEach((file) => expect(statSync(file).size).toBeLessThanOrEqual(60 * 1024));
    expect(Object.keys(drawn.spots)).toHaveLength(9);
    Object.values(drawn.spots).flat().forEach((share) => {
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThan(1);
    });
  });
});
