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

export function readCalculation(
  calculations: readonly SavedCalculation[],
  accountId: string,
  name: string,
): SavedCalculation | null {
  return calculations.find((row) => row.accountId === accountId && row.name === name) ?? null;
}
