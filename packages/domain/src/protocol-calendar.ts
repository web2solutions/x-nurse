/**
 * When a protocol is due, and which frequencies may enter the schedule
 * (001/FR-011, XNU-116). Weekly, every two weeks, and N times per week need
 * weekdays. Alternate days needs neither a weekday nor an interval.
 */

export const protocolFrequencies = [
  'daily',
  'twice_a_day',
  'weekly',
  'every_two_weeks',
  'alternate_days',
  'every_n_days',
  'as_needed',
  '2_per_week',
  '3_per_week',
  '4_per_week',
  '5_per_week',
  '6_per_week',
] as const;

export type ProtocolFrequency = (typeof protocolFrequencies)[number];

export type ScheduleRefusalCode =
  | 'dose_invalid'
  | 'times_invalid'
  | 'weekday_required'
  | 'interval_required';

export type CheckedSchedule = {
  doseMg: number;
  frequency: ProtocolFrequency;
  weekdays: number[];
  intervalDays: number | null;
  times: string[];
};

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/u;

const perWeekCount: Partial<Record<ProtocolFrequency, number>> = {
  '2_per_week': 2,
  '3_per_week': 3,
  '4_per_week': 4,
  '5_per_week': 5,
  '6_per_week': 6,
};

const dayMs = 86_400_000;

function isFrequency(value: string): value is ProtocolFrequency {
  return (protocolFrequencies as readonly string[]).includes(value);
}

function weekdayList(values: readonly number[]): number[] {
  return [...new Set(values.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort(
    (left, right) => left - right,
  );
}

function dayNumber(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export default class ProtocolCalendar {
  static isFrequency(value: string): value is ProtocolFrequency {
    return isFrequency(value);
  }

  /** Weekdays are required before these frequencies enter the schedule (AC-011.1). */
  static needsWeekdays(frequency: ProtocolFrequency): boolean {
    return frequency === 'weekly'
      || frequency === 'every_two_weeks'
      || perWeekCount[frequency] !== undefined;
  }

  static check(input: {
    doseMg: number;
    frequency: string;
    weekdays: readonly number[];
    intervalDays: number | null;
    times: readonly string[];
  }): { status: 'ok'; value: CheckedSchedule } | { status: 'refused'; code: ScheduleRefusalCode } {
    if (!(input.doseMg > 0)) {
      return { status: 'refused', code: 'dose_invalid' };
    }
    if (!isFrequency(input.frequency)) {
      return { status: 'refused', code: 'times_invalid' };
    }
    const times = [...new Set(input.times)];
    const countOk = ProtocolCalendar.#timeCount(input.frequency, times.length);
    const timesOk = countOk && times.every((time) => timePattern.test(time));
    if (!timesOk) {
      return { status: 'refused', code: 'times_invalid' };
    }
    const weekdays = ProtocolCalendar.needsWeekdays(input.frequency)
      ? weekdayList(input.weekdays)
      : [];
    if (ProtocolCalendar.needsWeekdays(input.frequency) && weekdays.length === 0) {
      return { status: 'refused', code: 'weekday_required' };
    }
    const required = perWeekCount[input.frequency];
    if (required !== undefined && weekdays.length !== required) {
      return { status: 'refused', code: 'weekday_required' };
    }
    if (input.frequency === 'every_n_days') {
      const interval = input.intervalDays;
      const intervalOk = interval !== null && Number.isInteger(interval) && interval >= 1;
      if (!intervalOk) {
        return { status: 'refused', code: 'interval_required' };
      }
    }
    return {
      status: 'ok',
      value: {
        doseMg: input.doseMg,
        frequency: input.frequency,
        weekdays,
        intervalDays: input.frequency === 'every_n_days' ? input.intervalDays : null,
        times: times.sort(),
      },
    };
  }

  static #timeCount(frequency: ProtocolFrequency, count: number): boolean {
    if (frequency === 'twice_a_day') {
      return count === 2;
    }
    if (frequency === 'as_needed') {
      return count <= 2;
    }
    return count >= 1 && count <= 2;
  }

  /** True when an active protocol generates a dose on that local day. As needed never does. */
  static due(input: {
    frequency: ProtocolFrequency;
    startedOn: string;
    day: string;
    weekdays: readonly number[];
    intervalDays: number | null;
  }): boolean {
    if (input.frequency === 'as_needed' || input.startedOn > input.day) {
      return false;
    }
    if (input.frequency === 'daily' || input.frequency === 'twice_a_day') {
      return true;
    }
    const elapsed = Math.round((dayNumber(input.day) - dayNumber(input.startedOn)) / dayMs);
    if (elapsed < 0) {
      return false;
    }
    if (input.frequency === 'alternate_days') {
      return elapsed % 2 === 0;
    }
    if (input.frequency === 'every_n_days') {
      const interval = input.intervalDays;
      return interval !== null && interval >= 1 && elapsed % interval === 0;
    }
    const weekday = new Date(`${input.day}T00:00:00Z`).getUTCDay();
    if (!input.weekdays.includes(weekday)) {
      return false;
    }
    if (input.frequency === 'every_two_weeks') {
      return Math.floor(elapsed / 7) % 2 === 0;
    }
    return true;
  }
}
