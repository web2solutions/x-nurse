import { describe, expect, it } from 'bun:test';
import { planAlerts } from './stock-alerts';

describe('stock alerts', () => {
  it('sends one alert per fact and stays quiet on the re-run', () => {
    const facts = [
      { id: 'item-1:expiry', kind: 'expiry' as const },
      { id: 'item-2:low', kind: 'low' as const },
    ];
    const first = planAlerts(facts, []);
    const second = planAlerts(facts, first.map((fact) => fact.id));
    expect(first).toEqual(facts);
    expect(second).toEqual([]);
  });
});
