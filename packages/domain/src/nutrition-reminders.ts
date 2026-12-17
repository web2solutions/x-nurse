import { localInstant } from './alert-preference';
import LocalCalendar from './local-calendar';
import LocalDayMath from './local-day';
import { mealSlots, type MealSlot } from './meal-slot';

export const waterIntervals = [60, 90, 120, 180, 240] as const;

/** How long after its time a reminder may still be sent (014/FR-061). */
export const reminderGraceMinutes = 30;

export type NutritionReminderChoices = {
  readonly meals: {
    readonly enabled: boolean;
    /** Local 'HH:MM' for each meal; null sends none for that meal. */
    readonly times: Readonly<Record<MealSlot, string | null>>;
  };
  readonly water: {
    readonly enabled: boolean;
    readonly start: string;
    readonly end: string;
    readonly everyMinutes: number;
  };
};

export type DueReminder = {
  readonly key: string;
  readonly localDay: string;
  /** Null for water. */
  readonly mealSlot: MealSlot | null;
};

const minutesOf = (time: string): number => (
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
);

const timeOf = (minutes: number): string => (
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
);

/** The meal and water reminders of one account (014/FR-061). */
export default class NutritionReminders {
  /** What an account that never chose has: both off, with ordinary times ready to turn on. */
  static readonly initial: NutritionReminderChoices = {
    meals: {
      enabled: false,
      times: {
        breakfast: '07:30',
        'morning-snack': null,
        lunch: '12:30',
        'afternoon-snack': null,
        dinner: '19:30',
        supper: null,
      },
    },
    water: {
      enabled: false, start: '09:00', end: '19:00', everyMinutes: 120,
    },
  };

  readonly #choices: NutritionReminderChoices;

  constructor(choices: NutritionReminderChoices) {
    this.#choices = choices;
  }

  /**
   * The reminders whose time came in the last minutes. Yesterday counts too, because a late
   * reminder of that day may be reached after midnight.
   */
  due(now: Date, timeZone: string): DueReminder[] {
    const today = new LocalCalendar(timeZone).dayOf(now);
    return [LocalDayMath.shift(today, -1), today].flatMap((localDay) => (
      this.#timesOfDay().flatMap(({ key, time, mealSlot }) => {
        const late = now.getTime() - localInstant(localDay, time, timeZone).getTime();
        return late >= 0 && late < reminderGraceMinutes * 60_000
          ? [{ key, localDay, mealSlot }]
          : [];
      })
    ));
  }

  #timesOfDay(): { key: string; time: string; mealSlot: MealSlot | null }[] {
    const { meals, water } = this.#choices;
    const mealTimes = meals.enabled ? mealSlots.flatMap((mealSlot) => {
      const time = meals.times[mealSlot];
      return time === null ? [] : [{ key: `meal:${mealSlot}`, time, mealSlot }];
    }) : [];
    const start = minutesOf(water.start);
    const count = water.enabled
      ? Math.floor((minutesOf(water.end) - start) / water.everyMinutes) + 1
      : 0;
    const waterTimes = Array.from({ length: count }, (_unused, index) => {
      const time = timeOf(start + index * water.everyMinutes);
      return { key: `water:${time}`, time, mealSlot: null };
    });
    return [...mealTimes, ...waterTimes];
  }
}
