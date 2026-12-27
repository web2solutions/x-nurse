/** What a person reads of a catalog recipe. Any change is another version (037, section 8). */
export type RecipeContent = {
  readonly name: string;
  readonly occasion: string;
  readonly yieldPortions: number;
  readonly diets: readonly string[];
  /** The Atkins phase. Null on a recipe of the other diets. */
  readonly phase: number | null;
  /** The grams of the whole recipe. */
  readonly items: readonly { readonly foodName: string; readonly grams: number }[];
  readonly steps: readonly { readonly text: string; readonly minutes: number | null }[];
};

export type RecipeDifference = {
  readonly part: 'name' | 'occasion' | 'yield' | 'diets' | 'phase' | 'food' | 'step';
  /** The food, or the number of the step. Null for the other parts. */
  readonly of: string | null;
  /** Null when the part is new. */
  readonly before: string | null;
  /** Null when the part is gone. */
  readonly after: string | null;
};

const text = (value: string | number | null): string | null => (
  value === null ? null : String(value)
);

const stepText = (
  step: RecipeContent['steps'][number] | undefined,
): string | null => {
  if (step === undefined) {
    return null;
  }
  return step.minutes === null ? step.text : `${step.text} (${step.minutes} min)`;
};

const gramsByFood = ({ items }: RecipeContent): Map<string, number> => items.reduce(
  (all, { foodName, grams }) => all.set(foodName, (all.get(foodName) ?? 0) + grams),
  new Map<string, number>(),
);

/** What changed from one version of a recipe to another. */
export default class RecipeDifferences {
  /** In the order a person reads a recipe (037/FR-017). */
  static between(before: RecipeContent, after: RecipeContent): RecipeDifference[] {
    const [had, has] = [gramsByFood(before), gramsByFood(after)];
    const steps = Math.max(before.steps.length, after.steps.length);
    const all: RecipeDifference[] = [
      {
        part: 'name', of: null, before: before.name, after: after.name,
      },
      {
        part: 'occasion', of: null, before: before.occasion, after: after.occasion,
      },
      {
        part: 'yield', of: null, before: text(before.yieldPortions), after: text(after.yieldPortions),
      },
      {
        part: 'diets', of: null, before: before.diets.join(', '), after: after.diets.join(', '),
      },
      {
        part: 'phase', of: null, before: text(before.phase), after: text(after.phase),
      },
      ...[...new Set([...had.keys(), ...has.keys()])].map((food): RecipeDifference => ({
        part: 'food',
        of: food,
        before: text(had.get(food) ?? null),
        after: text(has.get(food) ?? null),
      })),
      ...Array.from({ length: steps }, (_, index): RecipeDifference => ({
        part: 'step',
        of: String(index + 1),
        before: stepText(before.steps[index]),
        after: stepText(after.steps[index]),
      })),
    ];
    return all.filter((one) => one.before !== one.after);
  }
}
