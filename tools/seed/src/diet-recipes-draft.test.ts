import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';

type Food = { namePt: string; category: string };
type Recipe = {
  id: string; slug: string; name: string; occasion: string; diets: string[];
  items: { namePt: string; grams: number }[];
  steps: { text: string; minutes: number | null }[];
  reviewedBy: string | null; reviewedOn: string | null;
};
type Diet = {
  slug: string;
  limits: { excludes: { categories: string[]; foods: string[]; except: string[] } };
};

const read = <T>(name: string): T => (
  JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8')) as T
);

const foods = [...read<Food[]>('foods'), ...read<Food[]>('keto-foods')];
const diets = read<Diet[]>('diets');
const draft = read<{ format: number; recipes: Recipe[] }>('diet-recipes-draft');

/** The rules themselves run on the seeded values, in `seed-cli.test.ts`. */
describe('draft of the diet recipes (029/T-023)', () => {
  it('has 30 recipes for each diet, and at least three for each occasion', () => {
    diets.forEach(({ slug }) => {
      const own = draft.recipes.filter((recipe) => recipe.diets.includes(slug));
      expect(own.length, slug).toBe(30);
      ['breakfast', 'meal', 'snack', 'dessert', 'pre-training', 'post-training']
        .forEach((occasion) => {
          expect(own.filter((recipe) => recipe.occasion === occasion).length, `${slug} ${occasion}`)
            .toBeGreaterThanOrEqual(3);
        });
    });
  });

  it('names each recipe once, with another set of foods', () => {
    const once = (values: string[]): void => {
      expect(new Set(values).size).toBe(values.length);
    };
    once(draft.recipes.map(({ id }) => id));
    once(draft.recipes.map(({ slug }) => slug));
    once(draft.recipes.map(({ name }) => name));
    once(draft.recipes.map(({ items }) => items.map(({ namePt }) => namePt).sort().join(', ')));
  });

  it('says nobody reviewed it, because an agent wrote it', () => {
    expect(draft.format).toBe(2);
    expect(draft.recipes.filter(({ reviewedBy, reviewedOn }) => (
      reviewedBy !== null || reviewedOn !== null
    ))).toEqual([]);
  });

  it('limits each diet by foods and categories that exist', () => {
    const names = new Set(foods.map(({ namePt }) => namePt));
    const categories = new Set(foods.map(({ category }) => category));
    diets.forEach(({ slug, limits }) => {
      const { excludes } = limits;
      expect([...excludes.foods, ...excludes.except].filter((name) => !names.has(name)), slug)
        .toEqual([]);
      expect(excludes.categories.filter((name) => !categories.has(name)), slug).toEqual([]);
    });
  });
});
