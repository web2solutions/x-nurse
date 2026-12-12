import { describe, expect, it } from 'bun:test';
import { recordHourlyRate, type RateRow } from './exchange-rate';

describe('exchange rate', () => {
  it('writes one row per hour and keeps the last rate when the source fails', () => {
    const first = recordHourlyRate([], { hour: '2026-11-29T12', value: 5.1 });
    const sameHour = recordHourlyRate(first, { hour: '2026-11-29T12', value: 5.2 });
    const nextHour = recordHourlyRate(sameHour, { hour: '2026-11-29T13', value: 5.3 });
    const failed = recordHourlyRate(nextHour, { hour: '2026-11-29T14', failed: true });
    const expected: RateRow[] = [
      { hour: '2026-11-29T12', value: 5.1, source: 'ptax' },
      { hour: '2026-11-29T13', value: 5.3, source: 'ptax' },
    ];
    expect(sameHour).toEqual(first);
    expect(failed).toEqual(expected);
  });
});
