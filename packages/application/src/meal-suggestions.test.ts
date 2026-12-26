import { expect, it } from 'bun:test';
import MealSuggestions from './meal-suggestions';

type Deps = ConstructorParameters<typeof MealSuggestions>[0];

it('029/FR-010 sets apart only the meals after the next one, not a skipped one', async () => {
  const planned = (mealSlot: string, calories: number) => ({
    mealSlot, calories, outcome: null, dish: null, items: [],
  });
  const suggestions = new MealSuggestions({
    book: {
      offered: async () => [{
        key: 'a',
        recipeId: 'a',
        savedMealId: null,
        name: 'Prato',
        occasion: 'meal',
        minutes: null,
        calories: 1000,
        foods: [],
      }],
    },
    plan: {
      day: async () => [planned('breakfast', 500), planned('dinner', 400), planned('supper', 300)],
    },
    diary: { listRows: async () => [] },
    targets: {
      upTo: async () => ({
        effectiveDay: '2026-12-26', calories: 2000, protein: 100, carbohydrate: 200, fat: 60,
      }),
    },
    diets: {
      choice: async () => ({ dietSlug: null, fastingWindow: null, fastingLowDays: [] }),
    },
    plans: {},
    newId: () => 'id',
  } as unknown as Deps);
  // 2000 less the supper still to come leaves 1700 for the dinner.
  expect(await suggestions.next('m', '2026-12-26', 19))
    .toMatchObject({ mealSlot: 'dinner', dishes: [{ scale: 1.7 }] });
});
