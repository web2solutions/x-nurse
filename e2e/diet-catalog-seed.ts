import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { foodSnapshotFile, importFoods, withFoodCatalogWrite } from './nutrition-support';

type Row = { namePt: string };

const file = (name: string): string => (
  fileURLToPath(new URL(`../tools/seed/data/${name}.json`, import.meta.url))
);
const json = <T>(name: string): T => JSON.parse(readFileSync(file(name), 'utf8')) as T;

/** The committed recipes of the ten diets. */
export const { recipes } = json<{ recipes: { name: string; items: Row[] }[] }>('diet-recipes');

/** Writes the committed foods, diets, recipes, and menus with the same importers of the product. */
export async function seedDietCatalog(): Promise<void> {
  const names = new Set(recipes.flatMap(({ items }) => items.map(({ namePt }) => namePt)));
  const rows = [...json<Row[]>('foods'), ...json<Row[]>('keto-foods')]
    .filter(({ namePt }) => names.has(namePt));
  await withFoodCatalogWrite(() => {
    expect(importFoods(foodSnapshotFile(rows))).toContain(`"upserts":${rows.length}`);
    const { stdout, stderr } = spawnSync(
      process.execPath,
      new EngineeringProcess().cliArguments('packages/adapters/src/diet-catalog-cli.ts', [
        file('diets'), file('diet-recipes'), file('diet-menus'),
      ]),
      { env: process.env, stdio: 'pipe', encoding: 'utf8' },
    );
    expect(`${stdout}${stderr}`).toContain(`"recipes":${recipes.length}`);
  });
}
