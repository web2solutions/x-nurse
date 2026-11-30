export const rateSources = ['ptax', 'manual'] as const;

export type RateRow = {
  hour: string;
  value: number;
  source: (typeof rateSources)[number];
};

export function recordHourlyRate(
  history: readonly RateRow[],
  input: { hour: string; value: number } | { hour: string; failed: true },
): RateRow[] {
  if ('failed' in input) {
    return [...history];
  }
  if (history.some((row) => row.hour === input.hour)) {
    return [...history];
  }
  return [...history, { hour: input.hour, value: input.value, source: 'ptax' }];
}
