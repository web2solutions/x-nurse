import { describe, expect, it } from 'bun:test';
import HourlyRateRefresh, { type RateSource } from './hourly-rate-refresh';
import type { ExchangeRate, OperationsStore, ScheduledRun } from './operations-desk';

const now = new Date('2026-12-12T16:20:00Z');

const automatic = (hour: string, rate: number): ExchangeRate => ({
  effectiveHour: new Date(hour),
  source: 'automatic',
  rate,
  reason: null,
  recordedAt: now,
});

function fixture(rows: ExchangeRate[], quote: { value: number; at: Date } | null) {
  const written: { effectiveHour: Date; rate: number; at: Date }[] = [];
  const source: RateSource = { latest: async () => quote };
  const store: OperationsStore = {
    runs: async () => [] as ScheduledRun[],
    start: async () => undefined,
    finish: async () => undefined,
    rates: async () => rows,
    saveManualRate: async () => undefined,
    saveAutomaticRate: async (rate) => {
      written.push(rate);
    },
  };
  const refresh = new HourlyRateRefresh({ source, store, clock: { now: () => now } });
  return { refresh, written };
}

describe('hourly rate refresh', () => {
  it('writes the new hour and keeps the previous rows with their dates (AC-012.1)', async () => {
    const { refresh, written } = fixture(
      [automatic('2026-12-12T16:00:00Z', 5.4321)],
      { value: 5.4444, at: new Date('2026-12-12T17:11:00.42-03:00') },
    );
    await expect(refresh.run()).resolves.toEqual({ affected: 1, failures: 0 });
    expect(written).toEqual([{
      effectiveHour: new Date('2026-12-12T17:00:00-03:00'),
      rate: 5.4444,
      at: now,
    }]);
  });

  it('writes nothing for a bulletin whose hour is already recorded', async () => {
    const { refresh, written } = fixture(
      [automatic('2026-12-12T16:00:00Z', 5.4321)],
      { value: 5.44, at: new Date('2026-12-12T13:30:00-03:00') },
    );
    await expect(refresh.run()).resolves.toEqual({ affected: 0, failures: 0 });
    expect(written).toHaveLength(0);
  });

  it('keeps the last rate when the source fails (002/FR-012)', async () => {
    const { refresh, written } = fixture([automatic('2026-12-12T16:00:00Z', 5.4321)], null);
    await expect(refresh.run()).resolves.toEqual({ affected: 0, failures: 1 });
    expect(written).toHaveLength(0);
  });
});
