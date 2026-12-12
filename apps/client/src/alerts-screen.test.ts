import { describe, expect, it } from 'bun:test';
import { deliverAlert, openDay } from './alerts-screen';

describe('alerts', () => {
  it('does not fire an alert outside the window', () => {
    const devices = [{ token: 'web-1', platform: 'web' as const }];
    const preference = { enabled: true, windowStart: '08:00', windowEnd: '21:00' };
    expect(deliverAlert(preference, '22:30', devices).delivered).toEqual([]);
    expect(deliverAlert(preference, '09:00', devices).delivered).toEqual(['web-1']);
    expect(openDay([
      { kind: 'reconstituted', localDay: '2026-11-29' },
      { kind: 'dose confirmed', localDay: '2026-11-29' },
      { kind: 'protocol activated', localDay: '2026-11-29' },
    ], '2026-11-29')).toHaveLength(3);
  });
});
