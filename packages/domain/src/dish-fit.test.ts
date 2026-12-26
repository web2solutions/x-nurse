import { describe, expect, it } from 'bun:test';
import DishFit from './dish-fit';
import { mealSlots } from './meal-slot';
import NextMeal from './next-meal';
import WeekFill, { type FillDay } from './week-fill';

const dish = (key: string, calories: number, occasion: string | null = 'meal') => (
  { key, calories, occasion }
);

describe('DishFit (029/FR-010, FR-012)', () => {
  it('shares what is left among the free meals, and gives all of it to the last one', () => {
    const day = { left: 2_000, target: 2_000 };
    const whole = mealSlots.reduce((sum, slot) => sum + DishFit.aim(slot, mealSlots, day), 0);
    expect(Math.round(whole)).toBe(2_000);
    expect(DishFit.aim('dinner', ['dinner'], { left: 700, target: 2_000 })).toBe(700);
    expect(DishFit.aim('dinner', [], { left: 700, target: 2_000 })).toBe(700);
  });

  it('never suggests a meal away when the day is full or past its target', () => {
    expect(DishFit.aim('dinner', ['dinner'], { left: 0, target: 2_000 })).toBe(250);
    expect(DishFit.aim('dinner', ['dinner'], { left: -900, target: 2_000 })).toBe(250);
  });

  it('keeps a size between half and twice the portion', () => {
    expect([100, 400, 620, 5_000].map((aim) => DishFit.size(400, aim))).toEqual([0.5, 1, 1.6, 2]);
    expect(DishFit.size(400, null)).toBe(1);
    expect(DishFit.size(0, 500)).toBe(1);
  });

  it('ranks by the energy, then by use, then by the portion, and keeps the occasion', () => {
    const dishes = [
      dish('far', 100), dish('double', 300), dish('own', 600, null), dish('exact', 600),
      dish('snack', 600, 'snack'),
    ];
    const keys = (uses?: ReadonlyMap<string, number>) => (
      DishFit.rank(dishes, 'dinner', 600, uses).map((one) => one.dish.key)
    );
    expect(keys()).toEqual(['exact', 'own', 'double', 'far']);
    expect(keys(new Map([['exact', 1]]))).toEqual(['own', 'double', 'exact', 'far']);
    expect(DishFit.rank(dishes, 'supper', null).map(({ scale }) => scale)).toEqual([1, 1]);
  });
});

describe('NextMeal (029/FR-010)', () => {
  it('names the meal of an hour', () => {
    expect([0, 9, 10, 13, 16, 21, 22].map(NextMeal.slotAt)).toEqual([
      'breakfast', 'breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper',
    ]);
  });

  it('takes a planned meal after the last logged one, at any hour', () => {
    const states = { lunch: 'logged', dinner: 'planned' } as const;
    mealSlots.forEach((now) => expect(NextMeal.of(states, now)).toBe('dinner'));
    // A planned meal still ahead comes before one the member left behind.
    const two = { breakfast: 'planned', dinner: 'planned' } as const;
    expect(NextMeal.of(two, 'lunch')).toBe('dinner');
    expect(NextMeal.of(two, 'supper')).toBe('dinner');
    expect(NextMeal.of(two, null)).toBe('breakfast');
  });

  it('takes the meal of this hour, or the first one after what was logged', () => {
    expect(NextMeal.of({}, 'lunch')).toBe('lunch');
    expect(NextMeal.of({ breakfast: 'logged' }, null)).toBe('morning-snack');
    expect(NextMeal.of({ dinner: 'logged' }, 'lunch')).toBe('supper');
  });

  it('closes the day after supper', () => {
    expect(NextMeal.of({ supper: 'logged' }, 'supper')).toBeNull();
  });
});

describe('WeekFill (029/FR-023)', () => {
  const day = (localDay: string, more: Partial<FillDay> = {}): FillDay => ({
    localDay, target: 2_000, spent: 0, free: ['lunch'], placed: [], ...more,
  });

  it('fills only the free meals and does not repeat a dish on neighboring days', () => {
    const { filled, unfilled } = WeekFill.choose([
      day('d1', { free: [], placed: ['a'] }), day('d2'), day('d3', { free: ['lunch', 'dinner'] }),
      day('d4', { free: [], placed: ['b'] }),
    ], ['a', 'b', 'c', 'd', 'e'].map((key) => dish(key, 600)));
    expect(unfilled).toEqual([]);
    expect(filled.map(({ localDay, mealSlot }) => `${localDay} ${mealSlot}`))
      .toEqual(['d2 lunch', 'd3 lunch', 'd3 dinner']);
    const keys = filled.map((one) => one.dish.key);
    expect(new Set(keys).size).toBe(3);
    expect(keys[0]).not.toBe('a');
    expect(keys.slice(1)).not.toContain('b');
  });

  it('repeats a dish only when no other suits, and leaves a meal free when none does', () => {
    const { filled, unfilled } = WeekFill.choose(
      [day('d1', { target: null }), day('d2', { free: ['lunch', 'supper'] })],
      [dish('a', 600)],
    );
    expect(filled.map(({ dish: { key }, scale }) => [key, scale > 0])).toEqual([['a', true], ['a', true]]);
    expect(filled[0]!.scale).toBe(1);
    expect(unfilled).toEqual([{ localDay: 'd2', mealSlot: 'supper' }]);
  });

  it('brings a whole free day close to the target', () => {
    const dishes = [
      dish('p', 300, 'breakfast'), dish('q', 150, 'snack'), dish('r', 160, 'snack'),
      dish('s', 90, 'dessert'), dish('t', 500), dish('u', 520),
    ];
    const { filled } = WeekFill.choose([day('d1', { free: mealSlots })], dishes);
    const total = filled.reduce((sum, one) => sum + one.dish.calories * one.scale, 0);
    expect(filled).toHaveLength(6);
    expect(Math.abs(total - 2_000)).toBeLessThan(200);
  });
});
