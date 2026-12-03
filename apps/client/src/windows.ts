export const windowScreen = 'windows' as const;

export type WindowDose = {
  id: string;
  product: string;
  quantity: number;
  state: 'pending' | 'taken';
};

export function confirmWindow(doses: readonly WindowDose[]): WindowDose[] {
  return doses.map((dose) => ({ ...dose, state: 'taken' }));
}

export type CombinedShot = {
  entries: { product: string; quantity: number; site: string; note: string }[];
  deducted: number;
};

export function confirmCombinedShot(
  doses: readonly WindowDose[],
  site: string,
  note: string,
): CombinedShot {
  const entries = doses.map((dose) => ({
    product: dose.product,
    quantity: dose.quantity,
    site,
    note,
  }));
  const deducted = entries.reduce((sum, entry) => sum + entry.quantity, 0);
  return { entries, deducted };
}
