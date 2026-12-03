import { describe, expect, it } from 'vitest';
import { deliverAlert } from './alerts-screen';

describe('alerts', () => {
  it('does not fire an alert outside the window', () => {
    const devices = [{ token: 'web-1', platform: 'web' as const }];
    const preference = { enabled: true, windowStart: '08:00', windowEnd: '21:00' };
    expect(deliverAlert(preference, '22:30', devices).delivered).toEqual([]);
    expect(deliverAlert(preference, '09:00', devices).delivered).toEqual(['web-1']);
  });
});
