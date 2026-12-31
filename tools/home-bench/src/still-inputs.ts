import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const scenes = 'packages/ui/src/components/UI/scenes';

/** The files that decide what the stills of the home scene show (decision 0085). */
export const stillInputs = [
  'packages/ui/src/bench-layout.ts',
  ...['bench-scene', 'gear-pieces', 'figures', 'food-pieces', 'food-parts', 'egg-pieces', 'pack-pieces', 'picture-cost']
    .map((name) => `${scenes}/${name}.tsx`),
];

/** One mark for the content of all of them. A changed scene asks for new stills. */
export default function stillMark(root: string): string {
  const hash = createHash('sha256');
  stillInputs.forEach((file) => hash.update(file).update(readFileSync(join(root, file))));
  return hash.digest('hex').slice(0, 16);
}
