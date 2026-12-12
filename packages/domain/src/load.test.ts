import { describe, expect, it } from 'bun:test';
import { confirmWithStock } from './rules';
import LocalCalendar from './local-calendar';

const samples = 200;
const readBudgetMs = 300;
const confirmBudgetMs = 500;

function percentile95(durations: number[]): number {
  const sorted = [...durations].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[index] ?? 0;
}

describe('load budget', () => {
  it('reads within 300 ms p95 and confirms a dose within 500 ms', async () => {
    const reads = Array.from({ length: samples }, () => {
      const started = performance.now();
      new LocalCalendar('America/Sao_Paulo').dayOf(new Date('2026-11-29T02:30:00.000Z'));
      return performance.now() - started;
    });
    const confirms = await Promise.all(Array.from({ length: samples }, async () => {
      const started = performance.now();
      await confirmWithStock(
        { doseId: 'dose-1', remaining: 10, quantity: 0.5 },
        async () => undefined,
        'en',
      );
      return performance.now() - started;
    }));
    expect(percentile95(reads)).toBeLessThan(readBudgetMs);
    expect(percentile95(confirms)).toBeLessThan(confirmBudgetMs);
  });
});
