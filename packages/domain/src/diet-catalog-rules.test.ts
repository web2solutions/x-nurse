import { describe, expect, it } from 'bun:test';
import DietCatalogRules, { type CatalogDish, type DietLimits } from './diet-catalog-rules';

const limits: DietLimits[] = [
  {
    slug: 'vegana',
    excludes: { categories: ['Carnes', 'Laticínios'], foods: ['Mel'], except: [] },
    maxCarbohydrate: null,
    maxSodium: null,
  },
  {
    slug: 'paleo',
    excludes: { categories: ['Laticínios'], foods: [], except: ['Ovo de Galinha'] },
    maxCarbohydrate: null,
    maxSodium: null,
  },
  {
    slug: 'cetogenica',
    excludes: { categories: [], foods: [], except: [] },
    maxCarbohydrate: 10,
    maxSodium: null,
  },
  {
    slug: 'dash',
    excludes: { categories: [], foods: [], except: [] },
    maxCarbohydrate: null,
    maxSodium: 600,
  },
  {
    slug: 'atkins',
    excludes: { categories: [], foods: [], except: [] },
    maxCarbohydrate: 30,
    maxSodium: null,
  },
];

const tofu = {
  foodName: 'Tofu', category: 'Outros', grams: 300, calories: 100, carbohydrate: 2, sodium: 10,
};
const spinach = {
  foodName: 'Espinafre', category: 'Vegetais', grams: 100, calories: 20, carbohydrate: 3, sodium: 80,
};

const dish: CatalogDish = {
  slug: 'tofu-com-espinafre',
  occasion: 'meal',
  yieldPortions: 1,
  diets: ['vegana'],
  phase: null,
  items: [tofu, spinach],
  steps: ['Grelhe o tofu.', 'Refogue o espinafre e sirva.'],
  reviewedBy: 'Maria Souza',
  reviewedOn: '2026-12-24',
};

const rules = new DietCatalogRules(limits);
const reasons = (...dishes: CatalogDish[]): string[] => (
  rules.refusedDishes(dishes).map(({ slug, reason }) => `${slug}: ${reason}`)
);

describe('diet catalog rules (029/FR-033, FR-034, FR-042)', () => {
  it('029/AC-033.1 accepts a reviewed dish that keeps every rule', () => {
    expect(reasons(dish)).toEqual([]);
    expect(rules.refusedDishes([])).toEqual([]);
  });

  it('029/AC-033.1 refuses a dish that no person reviewed', () => {
    expect(reasons({ ...dish, reviewedBy: null })).toEqual(['tofu-com-espinafre: review']);
    expect(reasons({ ...dish, reviewedBy: '  ' })).toEqual(['tofu-com-espinafre: review']);
    expect(reasons({ ...dish, reviewedOn: null })).toEqual(['tofu-com-espinafre: review']);
    expect(reasons({ ...dish, reviewedOn: '2026-02-30' })).toEqual(['tofu-com-espinafre: review']);
    expect(reasons({ ...dish, reviewedOn: '24/12/2026' })).toEqual(['tofu-com-espinafre: review']);
  });

  it('029/AC-033.1 refuses the same foods in the same proportion, whatever the size', () => {
    const twice = {
      ...dish,
      slug: 'copia',
      yieldPortions: 2,
      items: [{ ...spinach, grams: 200 }, { ...tofu, grams: 600 }],
    };
    expect(rules.refusedDishes([dish, twice])).toEqual([
      { slug: 'copia', reason: 'duplicate', detail: 'tofu-com-espinafre' },
    ]);
    // A gram more is not another dish.
    const mixed = (grams: number): CatalogDish => ({
      ...twice, items: [{ ...spinach, grams }, { ...tofu, grams: 600 }],
    });
    expect(reasons(dish, mixed(203))).toEqual(['copia: duplicate']);
    expect(reasons(dish, mixed(600))).toEqual([]);
    expect(reasons(dish, { ...twice, items: [{ ...tofu, grams: 600 }], steps: ['Grelhe o tofu.'] }))
      .toEqual([]);
  });

  it('029/FR-047 says which foods a diet leaves out', () => {
    const [vegan, paleo, keto] = limits as [DietLimits, DietLimits, DietLimits];
    const out = (diet: DietLimits, foodName: string, category: string | null) => (
      DietCatalogRules.leavesOut(diet, { foodName, category })
    );
    expect(out(vegan, 'Peito de Frango', 'Carnes')).toBe(true);
    expect(out(vegan, 'Mel', 'Doces')).toBe(true);
    expect(out(vegan, 'Tofu', 'Leguminosas')).toBe(false);
    expect(out(vegan, 'Sem grupo', null)).toBe(true);
    expect(out(paleo, 'Ovo de Galinha', 'Laticínios')).toBe(false);
    expect(out(keto, 'Sem grupo', null)).toBe(false);
  });

  it('029/AC-034.1 refuses a portion below the minimum of its occasion', () => {
    const at = (occasion: string, calories: number): string[] => reasons({
      ...dish, occasion, items: [{ ...tofu, grams: 100, calories }], steps: ['Grelhe o tofu.'],
    });
    expect(at('meal', 249)).toEqual(['tofu-com-espinafre: energy']);
    expect(at('meal', 250)).toEqual([]);
    expect(at('breakfast', 149)).toEqual(['tofu-com-espinafre: energy']);
    expect(at('breakfast', 150)).toEqual([]);
    ['snack', 'dessert', 'pre-training', 'post-training'].forEach((occasion) => {
      expect(at(occasion, 79)).toEqual(['tofu-com-espinafre: energy']);
      expect(at(occasion, 80)).toEqual([]);
    });
    // The minimum is of one portion, not of the whole recipe.
    expect(reasons({ ...dish, yieldPortions: 2 })).toEqual(['tofu-com-espinafre: energy']);
  });

  it('029/AC-034.1 does not read an unknown energy as enough', () => {
    expect(reasons({ ...dish, items: [tofu, { ...spinach, calories: null }] }))
      .toEqual(['tofu-com-espinafre: energy']);
    expect(reasons({ ...dish, yieldPortions: 0 })).toEqual(['tofu-com-espinafre: energy']);
    expect(reasons({ ...dish, items: [], steps: ['Sirva.'] }))
      .toEqual(['tofu-com-espinafre: energy']);
  });

  it('refuses an occasion the catalog does not have', () => {
    expect(rules.refusedDishes([{ ...dish, occasion: 'ceia' }])).toEqual([
      { slug: 'tofu-com-espinafre', reason: 'occasion', detail: 'ceia' },
    ]);
  });

  it('refuses a dish with no diet, an unknown diet, or a food the diet leaves out', () => {
    const egg = {
      foodName: 'Ovo de Galinha', category: 'Laticínios', grams: 200, calories: 150, carbohydrate: 1, sodium: 70,
    };
    const eggs = { ...dish, items: [egg], steps: ['Cozinhe os ovos.'] };
    expect(reasons({ ...dish, diets: [] })).toEqual(['tofu-com-espinafre: diet']);
    expect(reasons({ ...dish, diets: ['da-lua'] })).toEqual(['tofu-com-espinafre: diet']);
    expect(rules.refusedDishes([eggs])).toEqual([
      { slug: 'tofu-com-espinafre', reason: 'diet', detail: 'vegana: Ovo de Galinha' },
    ]);
    expect(reasons({ ...eggs, diets: ['paleo'] })).toEqual([]);
    expect(reasons({
      ...dish, items: [tofu, { ...spinach, foodName: 'Mel', category: 'Doces' }], steps: ['Tofu com mel.'],
    })).toEqual(['tofu-com-espinafre: diet']);
    // Without a category nobody can say that the diet accepts the food.
    expect(reasons({ ...dish, items: [{ ...tofu, category: null }], steps: ['Grelhe o tofu.'] }))
      .toEqual(['tofu-com-espinafre: diet']);
  });

  it('refuses a portion above the carbohydrate or the sodium of a diet', () => {
    const portion = (diet: string, food: Partial<typeof tofu>): string[] => reasons({
      ...dish, diets: [diet], items: [{ ...tofu, ...food }], steps: ['Grelhe o tofu.'],
    });
    expect(portion('cetogenica', { carbohydrate: 3.4 })).toEqual(['tofu-com-espinafre: diet']);
    expect(portion('cetogenica', { carbohydrate: 3.3 })).toEqual([]);
    expect(portion('dash', { sodium: 201 })).toEqual(['tofu-com-espinafre: diet']);
    expect(portion('dash', { sodium: 200 })).toEqual([]);
    expect(reasons({
      ...dish,
      diets: ['cetogenica'],
      items: [{ ...tofu, carbohydrate: null }],
      steps: ['Grelhe o tofu.'],
    })).toEqual(['tofu-com-espinafre: diet']);
  });

  it('refuses an Atkins dish whose phase is not the one of its carbohydrate (020)', () => {
    const phase = (value: number | null, carbohydrate: number): string[] => reasons({
      ...dish,
      diets: ['atkins'],
      phase: value,
      items: [{ ...tofu, grams: 1000, carbohydrate: carbohydrate / 10 }],
      steps: ['Grelhe o tofu.'],
    });
    expect(phase(1, 10)).toEqual([]);
    expect(phase(2, 20)).toEqual([]);
    expect(phase(3, 30)).toEqual([]);
    expect(phase(1, 11)).toEqual(['tofu-com-espinafre: diet']);
    expect(phase(null, 5)).toEqual(['tofu-com-espinafre: diet']);
  });

  it('029/AC-033.1 refuses steps that leave a food of the dish out', () => {
    expect(rules.refusedDishes([{ ...dish, steps: ['Grelhe o tofu.'] }])).toEqual([
      { slug: 'tofu-com-espinafre', reason: 'steps', detail: 'Espinafre' },
    ]);
    expect(reasons({ ...dish, steps: [] })).toEqual(['tofu-com-espinafre: steps']);
    // An accent, a plural, or one word of a long name is enough to name the food.
    expect(reasons({
      ...dish,
      items: [{ ...tofu, foodName: 'Maçã fuji' }, { ...spinach, foodName: 'Peito de Frango' }],
      steps: ['Junte as MACAS ao frango.'],
    })).toEqual([]);
    // Half a word is another word.
    expect(reasons({
      ...dish, items: [{ ...tofu, foodName: 'Figo' }], steps: ['Leve ao fogo com figado.'],
    })).toEqual(['tofu-com-espinafre: steps']);
  });

  const day = ['breakfast', 'meal', 'snack'].map((occasion) => ({
    ...dish, slug: `prato-${occasion}`, occasion, items: [{ ...tofu, grams: 400 }],
  }));
  const menu = day.map(({ slug, occasion }) => ({
    diet: 'vegana', dayKind: 'rest', occasion, recipeSlug: slug,
  }));

  it('029/AC-042.1 accepts a menu day of 1,200 kcal and refuses one below it', () => {
    expect(DietCatalogRules.refusedMenus(menu, day)).toEqual([]);
    expect(DietCatalogRules.refusedMenus(menu.slice(1), day)).toEqual([
      { diet: 'vegana', dayKind: 'rest', reason: 'energy' },
    ]);
  });

  it('029/AC-042.1 refuses a dish out of its occasion, repeated, or not published', () => {
    const swap = (index: number, change: object) => menu.map((row, at) => (
      at === index ? { ...row, ...change } : row
    ));
    const refused = (rows: typeof menu): string[] => (
      DietCatalogRules.refusedMenus(rows, day).map(({ reason }) => reason)
    );
    expect(refused(swap(2, { occasion: 'dessert' }))).toEqual(['occasion']);
    expect(refused([...menu, menu[1]!])).toEqual(['repeated']);
    expect(refused(swap(0, { recipeSlug: 'ausente' }))).toEqual(['dish']);
    expect(refused(menu.map((row) => ({ ...row, diet: 'paleo' })))).toEqual(['diet']);
  });
});
