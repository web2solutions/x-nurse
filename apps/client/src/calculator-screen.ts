import { blendShares, shownDose, type BlendPart } from '@x-nurse/domain';

export const calculatorScreen = 'calculator' as const;

export type SavedCalculation = {
  accountId: string;
  name: string;
  syringeUnits: number;
};

export function syringeMark(concentrationMgPerMl: number, doseMg: number): number {
  const ml = doseMg / concentrationMgPerMl;
  return Math.round(ml * 100);
}

export function saveCalculation(
  accountId: string,
  name: string,
  syringeUnits: number,
): SavedCalculation {
  return { accountId, name, syringeUnits };
}

export function cycleDose(dose: string): string {
  return shownDose(dose);
}

export function componentShares(
  parts: readonly BlendPart[],
  anchor: string,
  anchorDose: number,
): { perDose: { name: string; quantity: number }[]; total: number } {
  return blendShares(parts, anchor, anchorDose);
}

export function readCalculation(
  calculations: readonly SavedCalculation[],
  accountId: string,
  name: string,
): SavedCalculation | null {
  return calculations.find((row) => row.accountId === accountId && row.name === name) ?? null;
}
