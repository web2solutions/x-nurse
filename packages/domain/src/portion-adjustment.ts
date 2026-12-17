import { balanceKeys, type MacroAmounts } from './day-balance';

/** One planned food; only a chosen one may change (014/FR-042). */
export type AdjustablePortion = {
  readonly id: string;
  readonly grams: number;
  /** What 100 g of the food has; an unknown value counts as nothing. */
  readonly per100: Partial<Record<keyof MacroAmounts, number | null>>;
  readonly chosen: boolean;
};

const least = 0.5;
const most = 2;
const rounds = 300;

/**
 * Keeps the portions close to what the member wrote when several answers fit equally well, and
 * gives the search one single answer.
 */
const pull = 0.001;

const clamp = (value: number, low: number, high: number): number => (
  Math.min(high, Math.max(low, value))
);

/**
 * Brings a planned day closer to its target by changing only the grams of the chosen foods,
 * between half and twice what they were (014/FR-042). It is a calculation on foods the member
 * picked: it adds none, removes none, and advises nothing.
 *
 * It minimizes the squared relative distance to the energy and to the three macronutrients, one
 * food at a time. The function is convex and the limits are separate for each food, so this
 * reaches the best answer inside them.
 */
export default class PortionAdjustment {
  static toTarget(
    portions: readonly AdjustablePortion[],
    target: MacroAmounts,
  ): { readonly id: string; readonly grams: number }[] {
    const keys = balanceKeys.filter((key) => target[key] > 0);
    const chosen = portions.filter((portion) => portion.chosen);
    /** The part of each target one portion supplies at its present grams. */
    const supplied = (portion: AdjustablePortion): number[] => keys.map((key) => (
      ((portion.per100[key] ?? 0) * portion.grams) / 100 / target[key]
    ));
    const parts = chosen.map(supplied);
    const factors = chosen.map(() => 1);
    const distance = keys.map((_key, index) => (
      portions.reduce((sum, portion) => sum + supplied(portion)[index]!, 0) - 1
    ));
    for (let round = 0; round < rounds; round += 1) {
      parts.forEach((part, at) => {
        const now = factors[at]!;
        const slope = part.reduce((sum, value, index) => sum + value * distance[index]!, 0)
          + pull * (now - 1);
        const curve = part.reduce((sum, value) => sum + value * value, 0) + pull;
        const next = clamp(now - slope / curve, least, most);
        part.forEach((value, index) => { distance[index]! += value * (next - now); });
        factors[at] = next;
      });
    }
    return chosen.map(({ id, grams }, at) => ({
      id, grams: clamp(Math.round(grams * factors[at]!), grams * least, grams * most),
    }));
  }
}
