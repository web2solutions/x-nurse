export type PlateBreakdownValue = {
  barKg: number;
  platesKg: number[];
  remainderKg: number;
};

const plateGrams = [25000, 20000, 15000, 10000, 5000, 2500, 1250] as const;

const toGrams = (kg: number): number => Math.round(kg * 1000);

const toKg = (grams: number): number => grams / 1000;

/**
 * The plate breakdown (007/FR-006): integer-gram arithmetic, plates heaviest first from
 * 25 kg down to 1.25 kg, the same list on both sides. When the load is below the bar, or the
 * difference does not split into two equal gram amounts, no plate is invented and the whole
 * difference is the remainder. Anything under 1.25 kg per side stays the remainder.
 */
export default class Plates {
  static breakdown(loadKg: number, barKg: number): PlateBreakdownValue {
    const difference = toGrams(loadKg) - toGrams(barKg);
    if (difference < 0) {
      return { barKg, platesKg: [], remainderKg: toKg(-difference) };
    }
    if (difference % 2 !== 0) {
      return { barKg, platesKg: [], remainderKg: toKg(difference) };
    }
    const greedy = plateGrams.reduce<{ perSide: number; platesKg: number[] }>(
      (acc, plate) => {
        const count = Math.floor(acc.perSide / plate);
        return {
          perSide: acc.perSide - count * plate,
          platesKg: [...acc.platesKg, ...Array.from({ length: count }, () => toKg(plate))],
        };
      },
      { perSide: difference / 2, platesKg: [] },
    );
    return { barKg, platesKg: greedy.platesKg, remainderKg: toKg(greedy.perSide) };
  }
}
