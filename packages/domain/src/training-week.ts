/**
 * The member's training week (016/FR-022). Weekdays are ISO numbers, 1 = Monday to 7 = Sunday.
 * Every day is a local calendar day (`YYYY-MM-DD`) in the member's time zone, so the week never
 * shifts with the server clock.
 */

export type WeekdayNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type DayStatus = 'done' | 'planned' | 'missed' | 'rest';

export type WeekDay = {
  localDay: string;
  weekday: WeekdayNumber;
  today: boolean;
  /** Done wins over planned: a session on a rest day still counts as done. */
  status: DayStatus;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const defaults: Record<number, readonly WeekdayNumber[]> = {
  1: [1],
  2: [1, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 4, 5],
  6: [1, 2, 3, 4, 5, 6],
  7: [1, 2, 3, 4, 5, 6, 7],
};

export default class TrainingWeek {
  /** The weekdays a plan trains on by default for its number of days a week. */
  static defaultWeekdays(daysPerWeek: number): WeekdayNumber[] {
    const count = Math.min(7, Math.max(1, Math.round(daysPerWeek)));
    return [...(defaults[count] ?? defaults[3]!)];
  }

  /** Sorted, unique, and within 1..7; an empty or invalid list is null. */
  static normalize(weekdays: readonly number[]): WeekdayNumber[] | null {
    const valid = [...new Set(weekdays)]
      .filter((day): day is WeekdayNumber => Number.isInteger(day) && day >= 1 && day <= 7)
      .sort((left, right) => left - right);
    return valid.length === weekdays.length && valid.length > 0 ? valid : null;
  }

  static weekday(localDay: string): WeekdayNumber {
    const day = new Date(`${localDay}T12:00:00Z`).getUTCDay();
    return (day === 0 ? 7 : day) as WeekdayNumber;
  }

  static addDays(localDay: string, count: number): string {
    return new Date(Date.parse(`${localDay}T12:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
  }

  static monday(localDay: string): string {
    return TrainingWeek.addDays(localDay, 1 - TrainingWeek.weekday(localDay));
  }

  /**
   * Monday to Sunday of the week holding today, each day with its status. A planned weekday
   * before today is missed, unless it falls before the plan began.
   */
  static week(input: {
    today: string;
    weekdays: readonly WeekdayNumber[] | null;
    doneDays: ReadonlySet<string>;
    /** The first day of the plan: earlier days are never planned or missed. */
    since?: string | null;
  }): WeekDay[] {
    const monday = TrainingWeek.monday(input.today);
    const planned = new Set(input.weekdays ?? []);
    return Array.from({ length: 7 }, (_, offset) => {
      const localDay = TrainingWeek.addDays(monday, offset);
      const weekday = (offset + 1) as WeekdayNumber;
      let status: DayStatus = 'rest';
      if (input.doneDays.has(localDay)) {
        status = 'done';
      } else if (planned.has(weekday) && localDay >= (input.since ?? '')) {
        status = localDay < input.today ? 'missed' : 'planned';
      }
      return {
        localDay, weekday, today: localDay === input.today, status,
      };
    });
  }

  /**
   * The next day to train from today on: today itself when it is a planned weekday and no
   * session was done today, otherwise the next planned weekday. Null without weekdays.
   */
  static nextTrainingDay(input: {
    today: string;
    weekdays: readonly WeekdayNumber[] | null;
    doneToday: boolean;
  }): string | null {
    const planned = new Set(input.weekdays ?? []);
    if (planned.size === 0) return null;
    const start = input.doneToday ? 1 : 0;
    for (let offset = start; offset < start + 7; offset += 1) {
      const day = TrainingWeek.addDays(input.today, offset);
      if (planned.has(TrainingWeek.weekday(day))) return day;
    }
    return null;
  }

  /** Planned training days from `from` to `to`, both included. */
  static plannedDays(from: string, to: string, weekdays: readonly WeekdayNumber[]): number {
    if (to < from) return 0;
    const planned = new Set(weekdays);
    let count = 0;
    for (let day = from; day <= to; day = TrainingWeek.addDays(day, 1)) {
      if (planned.has(TrainingWeek.weekday(day))) count += 1;
    }
    return count;
  }
}
