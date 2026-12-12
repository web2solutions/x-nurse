import { describe, expect, it } from 'bun:test';
import { periodSpending } from './spending';

describe('period spending', () => {
  it('sums the month and the year', () => {
    const lines = [
      { at: '2026-11-02', usd: 10 },
      { at: '2026-11-20', usd: 4 },
      { at: '2026-12-01', usd: 6 },
    ];
    expect(periodSpending(lines, '2026-11', '2026')).toEqual({ month: 14, year: 20 });
  });
});
