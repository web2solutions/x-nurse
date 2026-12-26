import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';

type Food = { namePt: string; category: string };
type Recipe = {
  id: string; slug: string; name: string; occasion: string; diets: string[];
  items: { namePt: string; grams: number }[];
  steps: { text: string; minutes: number | null }[];
  reviewedBy: string; reviewedOn: string; review: string;
};
type Menu = { diet: string; dayKind: string; occasion: string; recipeSlug: string };
type Diet = {
  slug: string;
  body: string;
  quiz: { statement: string; holds: boolean }[];
  limits: { excludes: { categories: string[]; foods: string[]; except: string[] } };
};

const read = <T>(name: string): T => (
  JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8')) as T
);

const foods = [...read<Food[]>('foods'), ...read<Food[]>('keto-foods')];
const diets = read<Diet[]>('diets');
const catalog = read<{ format: number; recipes: Recipe[] }>('diet-recipes');

/** The rules themselves run on the seeded values, in `seed-cli.test.ts`. */
describe('diet recipes (029/T-024)', () => {
  it('has 30 recipes for each diet, and at least three for each occasion', () => {
    diets.forEach(({ slug }) => {
      const own = catalog.recipes.filter((recipe) => recipe.diets.includes(slug));
      expect(own.length, slug).toBe(30);
      ['breakfast', 'meal', 'snack', 'dessert', 'pre-training', 'post-training']
        .forEach((occasion) => {
          expect(own.filter((recipe) => recipe.occasion === occasion).length, `${slug} ${occasion}`)
            .toBeGreaterThanOrEqual(3);
        });
    });
  });

  it('has one statement for each paragraph of a diet, some true and some false (029/AC-046.1)', () => {
    diets.forEach(({ slug, body, quiz }) => {
      expect(quiz.length, slug).toBe(body.split('\n\n').length);
      expect(new Set(quiz.map(({ holds }) => holds)).size, slug).toBe(2);
      expect(new Set(quiz.map(({ statement }) => statement)).size, slug).toBe(quiz.length);
    });
  });

  it('names each recipe once, with another set of foods', () => {
    const once = (values: string[]): void => {
      expect(new Set(values).size).toBe(values.length);
    };
    once(catalog.recipes.map(({ id }) => id));
    once(catalog.recipes.map(({ slug }) => slug));
    once(catalog.recipes.map(({ name }) => name));
    once(catalog.recipes.map(({ items }) => items.map(({ namePt }) => namePt).sort().join(', ')));
  });

  it('029/AC-033.1 names who approved each recipe, when, and whether it was read alone', () => {
    expect(catalog.format).toBe(2);
    expect(catalog.recipes.filter(({ reviewedBy, reviewedOn, review }) => (
      reviewedBy.trim() === '' || !/^\d{4}-\d{2}-\d{2}$/.test(reviewedOn)
      || !['one-by-one', 'bulk'].includes(review)
    ))).toEqual([]);
  });

  it('029/T-025 gives each diet a day of training and a day of rest, without a shared dish', () => {
    const menus = read<Menu[]>('diet-menus');
    const occasions = ['breakfast', 'dessert', 'meal', 'post-training', 'pre-training', 'snack'];
    expect(menus).toHaveLength(diets.length * 2 * occasions.length);
    diets.forEach(({ slug }) => {
      const own = menus.filter(({ diet }) => diet === slug);
      ['training', 'rest'].forEach((kind) => {
        expect(own.filter(({ dayKind }) => dayKind === kind).map(({ occasion }) => occasion).sort())
          .toEqual(occasions);
      });
      expect(new Set(own.map(({ recipeSlug }) => recipeSlug)).size, slug).toBe(own.length);
    });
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
