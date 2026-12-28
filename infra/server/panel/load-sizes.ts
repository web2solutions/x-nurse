/** What the job may choose. Everything else of the load is fixed here. */
export const mostVisitors = [40, 80, 160, 320] as const;
export const stepSeconds = [10, 20, 60] as const;
export type LoadSize = { visitors: number; seconds: number };

export function sizeOf(value: unknown): LoadSize | null {
  const { visitors, seconds } = Object(value) as Partial<LoadSize>;
  return (mostVisitors as readonly unknown[]).includes(visitors)
    && (stepSeconds as readonly unknown[]).includes(seconds)
    ? { visitors: visitors!, seconds: seconds! } : null;
}
