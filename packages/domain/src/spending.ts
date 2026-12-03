export type SpendLine = { at: string; usd: number };

export const spendingTotals = ['month', 'year'] as const;

export function periodSpending(
  lines: readonly SpendLine[],
  month: string,
  year: string,
): { month: number; year: number } {
  const sum = (prefix: string) => lines.reduce((total, line) => (
    line.at.startsWith(prefix) ? total + line.usd : total
  ), 0);
  return { month: sum(month), year: sum(year) };
}
