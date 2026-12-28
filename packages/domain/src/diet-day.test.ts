import { describe, expect, it } from 'bun:test';
import DietDay, { type DietDayDish, type DietDayTarget } from './diet-day';
import type { DietLimits } from './diet-catalog-rules';

const food = (foodName: string, grams: number, category: string | null = 'Carnes') => ({
  foodName, category, grams,
});

const dish = (
  occasion: string,
  calories: number,
  extras: Partial<DietDayDish> = {},
): DietDayDish => ({
  occasion,
  name: occasion,
  phase: extras.phase ?? null,
  calories,
  protein: extras.protein ?? 20,
  carbohydrate: extras.carbohydrate ?? 10,
  fat: extras.fat ?? 8,
  fiber: extras.fiber === undefined ? 2 : extras.fiber,
  sodium: extras.sodium === undefined ? 100 : extras.sodium,
  foods: extras.foods ?? [food('Frango', 100)],
});

const day = (calories: number, extras: Partial<DietDayDish> = {}): DietDayDish[] => (
  ['breakfast', 'meal', 'snack', 'dessert', 'pre-training', 'post-training']
    .map((occasion) => dish(occasion, calories / 6, extras))
);

const target = (calories: number, protein = 100): DietDayTarget => ({
  calories, protein, carbohydrate: 150, fat: 50,
});

const limits = (slug: string, extras: Partial<DietLimits> = {}): DietLimits => ({
  slug,
  excludes: extras.excludes ?? { categories: [], foods: [], except: [] },
  maxCarbohydrate: extras.maxCarbohydrate ?? null,
  maxSodium: extras.maxSodium ?? null,
});

describe('DietDay (029/FR-041, 029/FR-043)', () => {
  it('scales one factor for every dish, kept between half and twice', () => {
    const scaled = DietDay.of({
      dishes: day(1200),
      target: target(1605),
      limits: null,
      diary: [],
    });
    expect(scaled.factor).toBeCloseTo(1605 / 1200);
    expect(scaled.energy).toBe('fits');
    expect(scaled.dishes[0]?.foods[0]?.grams).toBeCloseTo((100 * 1605) / 1200);
  });

  it('does not scale without a target, and asks for it', () => {
    const scaled = DietDay.of({
      dishes: day(1400), target: null, limits: null, diary: [],
    });
    expect(scaled.factor).toBe(1);
    expect(scaled.energy).toBe('no-target');
    expect(scaled.totals.calories).toBe(1400);
  });

  it('says how many kilocalories are missing when half the day is still short', () => {
    const scaled = DietDay.of({
      dishes: day(1200),
      target: target(2800),
      limits: null,
      diary: [],
    });
    expect(scaled.factor).toBe(2);
    expect(scaled.energy).toBe('short');
    expect(scaled.energyGap).toBe(400);
  });

  it('says the protein shortage in grams below 85% of the target', () => {
    const scaled = DietDay.of({
      dishes: day(1600, { protein: 10 }),
      target: target(1600, 100),
      limits: null,
      diary: [],
    });
    expect(scaled.proteinShort).toBe(40);
  });

  it('reads Cetogênica against 50 g of the day, not the 10 g of one portion', () => {
    const fits = DietDay.of({
      dishes: day(1600, { carbohydrate: 8 }),
      target: target(1600),
      limits: limits('cetogenica', { maxCarbohydrate: 10 }),
      diary: [],
    });
    expect(fits.limit).toMatchObject({ kind: 'fits', ceiling: 50 });
    const over = DietDay.of({
      dishes: day(1600, { carbohydrate: 10 }),
      target: target(1600),
      limits: limits('cetogenica', { maxCarbohydrate: 10 }),
      diary: [],
    });
    expect(over.limit).toMatchObject({ kind: 'over', ceiling: 50 });
  });

  it('says Atkins cannot decide without fiber', () => {
    const scaled = DietDay.of({
      dishes: day(1600, { fiber: null }),
      target: target(1600),
      limits: limits('atkins'),
      diary: [],
    });
    expect(scaled.limit).toEqual({ kind: 'unknown', nutrient: 'fiber' });
  });

  it('marks chicken as leaving Vegana, in text', () => {
    const scaled = DietDay.of({
      dishes: day(1600),
      target: target(1600),
      limits: limits('vegana', {
        excludes: { categories: ['Carnes'], foods: [], except: [] },
      }),
      diary: [{ name: 'Frango', category: 'Carnes' }],
    });
    expect(scaled.leftOut).toEqual([{ name: 'Frango', reason: 'category' }]);
    expect(scaled.diaryEmpty).toBe(false);
  });

  it('says an empty diary, and still scales the day', () => {
    const scaled = DietDay.of({
      dishes: day(1600),
      target: target(1600),
      limits: limits('vegana'),
      diary: [],
    });
    expect(scaled.diaryEmpty).toBe(true);
    expect(scaled.leftOut).toEqual([]);
    expect(scaled.totals.calories).toBeCloseTo(1600);
  });

  it('covers the ten diets at four targets', () => {
    const slugs = [
      'cetogenica', 'low-carb', 'mediterranea', 'jejum-intermitente', 'paleo',
      'vegana', 'iifym', 'detox', 'dash', 'atkins',
    ];
    [1200, 1605, 2000, 2800].forEach((calories) => {
      slugs.forEach((slug) => {
        const scaled = DietDay.of({
          dishes: day(1500),
          target: target(calories),
          limits: limits(slug, slug === 'dash' ? { maxSodium: 600 } : {}),
          diary: [],
        });
        expect(scaled.factor).toBeGreaterThanOrEqual(0.5);
        expect(scaled.factor).toBeLessThanOrEqual(2);
        expect(scaled.dishes).toHaveLength(6);
      });
    });
  });
});
