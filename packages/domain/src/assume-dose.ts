export type AssumeDose = {
  id: string;
  state: 'pending' | 'taken';
  origin: 'manual' | 'automatic' | null;
  windowEnded: boolean;
  quantity: number;
};

export function closeAssumeWindows(
  mode: 'manual' | 'assume',
  doses: readonly AssumeDose[],
  stock: number,
): { doses: AssumeDose[]; stock: number } {
  if (mode === 'manual') {
    return { doses: [...doses], stock };
  }
  return doses.reduce<{ doses: AssumeDose[]; stock: number }>((acc, dose) => {
    if (dose.state !== 'pending' || !dose.windowEnded) {
      return { doses: [...acc.doses, dose], stock: acc.stock };
    }
    return {
      doses: [...acc.doses, { ...dose, state: 'taken', origin: 'automatic' }],
      stock: acc.stock - dose.quantity,
    };
  }, { doses: [], stock });
}

export function undoAssumedDose(
  dose: AssumeDose,
  stock: number,
): { dose: AssumeDose; stock: number } | { status: 'rejected' } {
  if (dose.state !== 'taken' || dose.origin !== 'automatic') {
    return { status: 'rejected' };
  }
  return {
    dose: { ...dose, state: 'pending', origin: null },
    stock: stock + dose.quantity,
  };
}
