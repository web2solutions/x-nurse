import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { DietCatalogRules, type DietLimits } from '@x-nurse/domain';
import FoodDietSeed from './food-diet-seed.ts';

const read = <T>(name: string): T => (
  JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8')) as T
);

type CatalogFood = {
  sourceId: string; namePt: string; category: string; nutrients: Record<string, number | null>;
};
type ReviewedFood = {
  sourceId: string; name: string; category: string; doubts?: Record<string, string>;
};

/** These two leave no food out, so no food is reviewed for them. */
const open = new Set(['jejum-intermitente', 'iifym']);

describe('foods classified by diet (023/FR-004, AC-004.2)', () => {
  const file = read<{ reviewedOn: string; foods: ReviewedFood[] }>('food-diets.json');
  const rows = FoodDietSeed.load(file);
  const catalog = [...read<CatalogFood[]>('foods.json'), ...read<CatalogFood[]>('keto-foods.json')];
  const bySource = new Map(catalog.map((food) => [food.sourceId, food]));
  const diets = read<{ slug: string; limits: Omit<DietLimits, 'slug'> }[]>('diets.json')
    .filter(({ slug }) => !open.has(slug));
  const limitsOf = new Map(diets.map(({ slug, limits }) => [slug, limits]));

  it('names foods of the catalog and diets with stored limits', () => {
    rows.forEach((row, index) => {
      const food = bySource.get(row.sourceId);
      expect(food?.namePt).toBe(file.foods[index]!.name);
      expect(food?.category).toBe(file.foods[index]!.category);
      row.diets.forEach((diet) => expect(limitsOf.has(diet)).toBe(true));
    });
    expect(limitsOf.size).toBe(8);
  });

  it('reviews every food the public list seeds (023/AC-004.2)', () => {
    expect([...bySource.keys()].sort()).toEqual(rows.map((row) => row.sourceId).sort());
  });

  it('fits no food in a diet that leaves it out, and no doubt is read as a fit', () => {
    const broken = rows.flatMap((row, index) => {
      const { name, category, doubts = {} } = file.foods[index]!;
      return row.diets.filter((diet) => (
        diet in doubts
        || DietCatalogRules.leavesOut(limitsOf.get(diet)!, { foodName: name, category })
      )).map((diet) => `${name}: ${diet}`);
    });
    expect(broken).toEqual([]);
  });

  it('fits every food of a recipe in the diets of that recipe', () => {
    const { recipes } = read<{
      recipes: { slug: string; diets: string[]; items: { namePt: string }[] }[];
    }>('diet-recipes.json');
    const fits = new Map<string, Set<string>>();
    rows.forEach((row, index) => {
      const { name } = file.foods[index]!;
      fits.set(name, new Set([...fits.get(name) ?? [], ...row.diets]));
    });
    const missing = recipes.flatMap((recipe) => recipe.items.flatMap(({ namePt }) => (
      recipe.diets.filter((diet) => !open.has(diet) && !fits.get(namePt)?.has(diet))
        .map((diet) => `${recipe.slug} ${namePt}: ${diet}`)
    )));
    expect(missing).toEqual([]);
  });

  it('keeps the carbohydrate and the sodium of the written criteria', () => {
    const recipeFoods = new Set(read<{ recipes: { items: { namePt: string }[] }[] }>('diet-recipes.json')
      .recipes.flatMap(({ items }) => items.map(({ namePt }) => namePt)));
    const over = rows.flatMap((row) => {
      const { namePt, nutrients } = bySource.get(row.sourceId)!;
      if (recipeFoods.has(namePt)) return [];
      return row.diets.filter((diet) => {
        const { maxCarbohydrate, maxSodium } = limitsOf.get(diet)!;
        return (maxCarbohydrate !== null && (nutrients.carbohydrate ?? 0) > maxCarbohydrate)
          || (maxSodium !== null && (nutrients.sodium ?? 0) > maxSodium);
      }).map((diet) => `${namePt}: ${diet}`);
    });
    expect(over).toEqual([]);
  });

  it('refuses a file it cannot trust', () => {
    const load = (foods: unknown) => () => FoodDietSeed.load({ foods });
    const row = { sourceId: 'a', diets: ['vegana'] };
    expect(() => FoodDietSeed.load([])).toThrow('no list of foods');
    expect(() => FoodDietSeed.load(null)).toThrow('no list of foods');
    expect(load([row, row])).toThrow('repeats a source id');
    expect(load([null])).toThrow('row 0 is not an object');
    expect(load([{ ...row, sourceId: ' ' }])).toThrow('no source id');
    ['vegana', [1], [''], ['vegana', 'vegana']].forEach((value) => {
      expect(load([{ ...row, diets: value }])).toThrow('no usable list of diets');
    });
  });
});
