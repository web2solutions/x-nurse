export const adHocPending = false;

export function logAdHoc(remaining: number, amount: number): {
  remaining: number;
  pendingRequired: false;
} {
  return { remaining: remaining - amount, pendingRequired: adHocPending };
}

export function logRetroactiveBatch(
  remaining: number,
  amounts: readonly number[],
  todayDose: number,
): { remaining: number; today: 'confirmed' | 'pending' } {
  const sum = amounts.reduce((total, amount) => total + amount, 0);
  return {
    remaining: remaining - sum,
    today: sum === todayDose ? 'confirmed' : 'pending',
  };
}
