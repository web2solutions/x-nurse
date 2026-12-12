import { describe, expect, it } from 'bun:test';

import ProtocolCalendar from './protocol-calendar';

const base = {
  doseMg: 0.5,
  weekdays: [] as number[],
  intervalDays: null as number | null,
  times: ['08:00'],
};

describe('ProtocolCalendar (001/FR-011, XNU-116)', () => {
  it('recognises a frequency and refuses one that is not in the set', () => {
    expect(ProtocolCalendar.isFrequency('daily')).toBe(true);
    expect(ProtocolCalendar.isFrequency('hourly')).toBe(false);
    expect(ProtocolCalendar.check({ ...base, frequency: 'hourly' })).toMatchObject({
      status: 'refused', code: 'times_invalid',
    });
    expect(ProtocolCalendar.check({ ...base, frequency: 'as_needed', times: [] }).status).toBe('ok');
    expect(ProtocolCalendar.check({
      ...base, frequency: 'as_needed', times: ['08:00', '12:00', '20:00'],
    })).toMatchObject({ status: 'refused', code: 'times_invalid' });
    expect(ProtocolCalendar.check({ ...base, frequency: 'daily', doseMg: 0 })).toMatchObject({
      status: 'refused', code: 'dose_invalid',
    });
  });

  it('AC-011.1 refuses weekly, every two weeks, and N per week without the weekdays', () => {
    expect(ProtocolCalendar.check({ ...base, frequency: 'weekly' }).status).toBe('refused');
    expect(ProtocolCalendar.check({ ...base, frequency: 'every_two_weeks' })).toMatchObject({
      status: 'refused', code: 'weekday_required',
    });
    expect(ProtocolCalendar.check({ ...base, frequency: '3_per_week', weekdays: [1, 3] })).toMatchObject({
      status: 'refused', code: 'weekday_required',
    });
  });

  it('accepts alternate days with neither a weekday nor an interval', () => {
    const checked = ProtocolCalendar.check({ ...base, frequency: 'alternate_days', weekdays: [1] });
    expect(checked).toMatchObject({
      status: 'ok',
      value: { frequency: 'alternate_days', weekdays: [], intervalDays: null },
    });
  });

  it('requires two times for twice a day and an interval for every N days', () => {
    expect(ProtocolCalendar.check({ ...base, frequency: 'twice_a_day' })).toMatchObject({
      status: 'refused', code: 'times_invalid',
    });
    expect(ProtocolCalendar.check({
      ...base, frequency: 'twice_a_day', times: ['08:00', '20:00'],
    }).status).toBe('ok');
    expect(ProtocolCalendar.check({ ...base, frequency: 'every_n_days' })).toMatchObject({
      status: 'refused', code: 'interval_required',
    });
    expect(ProtocolCalendar.check({ ...base, frequency: 'every_n_days', intervalDays: 3 }).status).toBe('ok');
  });

  it('plans alternate days, every N days, every two weeks, and never as-needed', () => {
    expect(ProtocolCalendar.due({
      frequency: 'alternate_days', startedOn: '2026-12-01', day: '2026-12-03', weekdays: [], intervalDays: null,
    })).toBe(true);
    expect(ProtocolCalendar.due({
      frequency: 'alternate_days', startedOn: '2026-12-01', day: '2026-12-02', weekdays: [], intervalDays: null,
    })).toBe(false);
    expect(ProtocolCalendar.due({
      frequency: 'every_n_days', startedOn: '2026-12-01', day: '2026-12-07', weekdays: [], intervalDays: 3,
    })).toBe(true);
    expect(ProtocolCalendar.due({
      frequency: 'every_two_weeks', startedOn: '2026-12-01', day: '2026-12-15', weekdays: [2], intervalDays: null,
    })).toBe(true);
    expect(ProtocolCalendar.due({
      frequency: 'every_two_weeks', startedOn: '2026-12-01', day: '2026-12-08', weekdays: [2], intervalDays: null,
    })).toBe(false);
    expect(ProtocolCalendar.due({
      frequency: 'as_needed', startedOn: '2026-12-01', day: '2026-12-01', weekdays: [], intervalDays: null,
    })).toBe(false);
    expect(ProtocolCalendar.due({
      frequency: '3_per_week', startedOn: '2026-12-01', day: '2026-12-02', weekdays: [1, 3, 5], intervalDays: null,
    })).toBe(true);
  });
});
