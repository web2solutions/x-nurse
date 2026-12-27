import { describe, expect, it } from 'bun:test';
import DietCatalogRules from './diet-catalog-rules';
import RecipeCheck, { type CheckedDish } from './recipe-check';

const free = { categories: [], foods: [], except: [] };
const check = new RecipeCheck(new DietCatalogRules([
  {
    slug: 'cetogenica', excludes: free, maxCarbohydrate: 10, maxSodium: null,
  },
  {
    slug: 'dash', excludes: free, maxCarbohydrate: null, maxSodium: 600,
  },
]));

const dish = (change: Partial<CheckedDish> = {}, carbohydrate = 9.5): CheckedDish => ({
  slug: 'salmao',
  occasion: 'meal',
  yieldPortions: 2,
  diets: ['cetogenica', 'dash'],
  phase: null,
  items: [{
    foodName: 'Salmão',
    category: 'Peixes',
    grams: 200,
    calories: 300,
    protein: 20,
    carbohydrate,
    fat: 12,
    fiber: null,
    sodium: 50,
  }],
  steps: ['Grelhe o salmão.'],
  reviewedBy: null,
  reviewedOn: null,
  ...change,
});

describe('RecipeCheck (037/FR-004 to FR-006)', () => {
  it('037/AC-004.2 says which food lacks a value, and never makes it zero', () => {
    const { amounts, broken } = check.of(dish());
    expect(amounts.find(({ nutrient }) => nutrient === 'fiber'))
      .toEqual({ nutrient: 'fiber', amount: null, unknownIn: ['Salmão'] });
    expect(amounts.find(({ nutrient }) => nutrient === 'protein')?.amount).toBe(20);
    expect(broken).toBeNull();
  });

  it('037/AC-005.1 says what is close to a limit, and what breaks it', () => {
    const standing = (carbohydrate: number) => check.of(dish({}, carbohydrate)).limits
      .find(({ diet }) => diet === 'cetogenica')?.standing;
    expect([8.9, 9, 9.5, 10, 10.1].map(standing))
      .toEqual(['kept', 'close', 'close', 'close', 'broken']);
    const energy = (yieldPortions: number) => check.of(dish({ yieldPortions })).limits[0];
    expect(energy(2)).toEqual({
      nutrient: 'calories', diet: null, kind: 'least', limit: 250, amount: 300, standing: 'kept',
    });
    expect(energy(2.2)?.standing).toBe('close');
    expect(energy(3)?.standing).toBe('broken');
    expect(check.of(dish({ occasion: 'brunch' })).broken?.reason).toBe('occasion');
  });

  it('037/FR-008 finds a rule without asking who reviewed, and never against itself', () => {
    const one = dish();
    expect(check.of(one, [one]).broken).toBeNull();
    expect(check.of(one, [{ ...one, slug: 'outro' }]).broken)
      .toEqual({ reason: 'duplicate', detail: 'outro' });
    expect(check.of(dish({}, 11)).broken).toEqual({ reason: 'diet', detail: 'cetogenica: carbohydrate' });
  });

  it('037/AC-026.1 names each food that no step has', () => {
    expect(RecipeCheck.unnamedFoods(['Salmão', 'Azeite de Oliva'], ['Grelhe o salmao.']))
      .toEqual(['Azeite de Oliva']);
    expect(RecipeCheck.unnamedFoods(['Salmão'], [])).toEqual(['Salmão']);
  });
});
