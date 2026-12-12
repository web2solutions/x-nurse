import { GuideModel } from '@x-nurse/ui/guide';

/** Diluent volumes offered on the reconstitution calculator, in millilitres. Stops at 3 mL. */
export const diluentChoices = GuideModel.waterChoices;

const positive = (value: number): boolean => Number.isFinite(value) && value > 0;

function masses(text: string): number[] {
  const labeled = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*mg\b/giu)]
    .map((match) => Number((match[1] ?? '').replace(',', '.')))
    .filter(positive);
  const bare = labeled.length ? [] : text
    .replace(/[[\]]/gu, '')
    .split(/[,;/]+/u)
    .map((part) => Number(part.trim().replace(',', '.')))
    .filter(positive);
  return [...new Set([...labeled, ...bare])].sort((left, right) => left - right);
}

/**
 * Sold vial masses when the guide lists them. Otherwise the single published
 * presentation, when it is a number of milligrams. Never a second invented mass.
 */
export function vialOptionsMg(
  offered: string | null | undefined,
  vialSize: string | null | undefined,
): number[] {
  const listed = masses(offered ?? '');
  if (listed.length) return listed;
  return masses(vialSize ?? '');
}

/** The planner opens at 2 mL. The published volume is only a label on that bar. */
export function startingWater(published: number | null | undefined): number {
  if (published === GuideModel.defaultWaterMl) return GuideModel.defaultWaterMl;
  return GuideModel.defaultWaterMl;
}

export function concentrationMgPerMl(vialMg: number, waterMl: number): number | null {
  if (!positive(vialMg) || !positive(waterMl)) return null;
  return vialMg / waterMl;
}
