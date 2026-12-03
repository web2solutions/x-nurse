function shiftDay(day: string, days: number): string {
  const parts = day.split('-').map((part) => Number(part));
  const year = parts[0] ?? 0;
  const month = parts[1] ?? 1;
  const date = parts[2] ?? 1;
  const utc = new Date(Date.UTC(year, month - 1, date));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export type ReconstitutedVial = {
  state: 'sealed' | 'in use';
  concentration: string;
  expiry: string;
  history: { quantity: number }[];
};

export function reconstituteVial(input: {
  totalMg: number;
  volumeMl: number;
  reconstitutedShelfDays: number;
  localDay: string;
}): ReconstitutedVial {
  if (input.volumeMl <= 0) {
    return {
      state: 'sealed',
      concentration: '',
      expiry: input.localDay,
      history: [],
    };
  }
  return {
    state: 'in use',
    concentration: `${input.totalMg / input.volumeMl} mg/ml`,
    expiry: shiftDay(input.localDay, input.reconstitutedShelfDays),
    history: [{ quantity: 0 }],
  };
}

export function openReadyItem(input: {
  reconstitutedShelfDays: number;
  localDay: string;
  opened: boolean;
}): { expiry: string; state: 'sealed' | 'in use'; asksReconstitution: false } {
  return {
    expiry: shiftDay(input.localDay, input.reconstitutedShelfDays),
    state: input.opened ? 'in use' : 'sealed',
    asksReconstitution: false,
  };
}

export function liquidTotal(
  concentration: number,
  volume: number,
): { total: number; asksReconstitution: false } {
  return { total: concentration * volume, asksReconstitution: false };
}

export function productShelf(product: {
  sealedDays: number;
  reconstitutedDays: number;
  halfLife: string | null;
}): { sealedDays: number; reconstitutedDays: number; halfLife: string | null } {
  return {
    sealedDays: product.sealedDays,
    reconstitutedDays: product.reconstitutedDays,
    halfLife: product.halfLife,
  };
}

export function remainingFromEntries(
  total: number,
  entries: readonly { quantity: number }[],
): number {
  const used = entries.reduce((sum, entry) => sum + entry.quantity, 0);
  return total - used;
}
