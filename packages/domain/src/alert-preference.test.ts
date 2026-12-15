import { describe, expect, test } from 'bun:test';
import {
  alertPreferenceErrors,
  alertWindowAllows,
  defaultAlertPreference,
  doseWindowOpened,
  localInstant,
  localTimeOf,
} from './alert-preference';

// 001/FR-047, AC-047.1 (XNU-62): the preference gates every device alert — off blocks, the
// time window bounds, and the lead opens the dose's window before its local time.

describe('alertPreferenceErrors', () => {
  const valid = {
    enabled: true, windowStart: '08:00', windowEnd: '22:00', leadMinutes: 15,
  };

  test('a complete preference passes', () => {
    expect(alertPreferenceErrors(valid)).toEqual([]);
  });

  test('bad time shapes and an out-of-range lead are named', () => {
    expect(alertPreferenceErrors({
      ...valid, windowStart: '8:00', windowEnd: '24:00', leadMinutes: 0,
    })).toEqual(['windowStart', 'windowEnd', 'leadMinutes']);
    expect(alertPreferenceErrors({ ...valid, leadMinutes: 241 })).toEqual(['leadMinutes']);
    expect(alertPreferenceErrors({ ...valid, leadMinutes: 2.5 })).toEqual(['leadMinutes']);
  });

  test('a non-boolean enabled is named', () => {
    expect(alertPreferenceErrors({ ...valid, enabled: 'yes' as unknown as boolean }))
      .toEqual(['enabled']);
  });
});

describe('alertWindowAllows', () => {
  const on = { ...defaultAlertPreference, enabled: true };

  test('off never allows, whatever the moment (AC-047.1)', () => {
    expect(alertWindowAllows(defaultAlertPreference, '10:00')).toBe(false);
  });

  test('bounds are inclusive', () => {
    expect(alertWindowAllows(on, '08:00')).toBe(true);
    expect(alertWindowAllows(on, '22:00')).toBe(true);
    expect(alertWindowAllows(on, '07:59')).toBe(false);
    expect(alertWindowAllows(on, '22:01')).toBe(false);
  });

  test('a window past midnight wraps', () => {
    const night = { ...on, windowStart: '22:00', windowEnd: '06:00' };
    expect(alertWindowAllows(night, '23:30')).toBe(true);
    expect(alertWindowAllows(night, '05:59')).toBe(true);
    expect(alertWindowAllows(night, '12:00')).toBe(false);
  });

  test('equal bounds allow the whole day', () => {
    expect(alertWindowAllows({ ...on, windowStart: '00:00', windowEnd: '00:00' }, '15:00'))
      .toBe(true);
  });
});

describe('localInstant and localTimeOf', () => {
  test('a São Paulo morning is three hours later in UTC', () => {
    expect(localInstant('2026-12-15', '08:30', 'America/Sao_Paulo').toISOString())
      .toBe('2026-12-15T11:30:00.000Z');
    expect(localTimeOf(new Date('2026-12-15T11:30:00Z'), 'America/Sao_Paulo')).toBe('08:30');
  });

  test('a zone with daylight saving resolves the offset of the day itself', () => {
    expect(localInstant('2026-07-15', '12:00', 'America/New_York').toISOString())
      .toBe('2026-07-15T16:00:00.000Z');
    expect(localInstant('2026-01-15', '12:00', 'America/New_York').toISOString())
      .toBe('2026-01-15T17:00:00.000Z');
  });

  test('midnight reads as 00, never as ICU hour 24', () => {
    expect(localTimeOf(new Date('2026-12-15T03:00:00Z'), 'America/Sao_Paulo')).toBe('00:00');
  });
});

describe('doseWindowOpened', () => {
  const due = ['2026-12-15', '08:30'] as const;

  test('the window opens exactly the lead minutes before the local due time', () => {
    const justBefore = new Date('2026-12-15T11:14:59Z'); // 08:14:59 local, lead 15
    const atOpen = new Date('2026-12-15T11:15:00Z');
    expect(doseWindowOpened(due[0], due[1], 15, justBefore, 'America/Sao_Paulo')).toBe(false);
    expect(doseWindowOpened(due[0], due[1], 15, atOpen, 'America/Sao_Paulo')).toBe(true);
  });

  test('the same instant opens a window in one zone and not in another', () => {
    // 11:14Z is 08:14 in São Paulo — one minute before the window — but 11:14 in UTC, past it.
    const now = new Date('2026-12-15T11:14:00Z');
    expect(doseWindowOpened(due[0], due[1], 15, now, 'America/Sao_Paulo')).toBe(false);
    expect(doseWindowOpened(due[0], due[1], 15, now, 'UTC')).toBe(true);
  });
});
