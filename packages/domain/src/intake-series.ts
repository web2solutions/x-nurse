import type { MacroAmounts } from './day-balance';
import LocalDayMath from './local-day';
import Rounding from './rounding';

/** A day of the range. `intake` is null when nothing was logged: a gap, not a zero. */
export type IntakeDay = {
  readonly localDay: string;
  readonly intake: MacroAmounts | null;
  readonly target: MacroAmounts | null;
  readonly waterMl: number | null;
};

export type IntakeMean = {
  /** Logged days that entered the mean. */
  readonly days: number;
  readonly mean: MacroAmounts | null;
  readonly waterDays: number;
  readonly waterMl: number | null;
};

export type TargetAdherence = {
  /** Logged and finished days that had a target. */
  readonly compared: number;
  readonly inside: number;
};

const lowest = 0.9;
const highest = 1.1;

const average = (values: readonly number[], places: number): number | null => (
  values.length === 0
    ? null
    : Rounding.halfAwayFromZero(
      values.reduce((sum, value) => sum + value, 0) / values.length,
      places,
    )
);

/** Means and adherence over the logged days of a range (014/FR-023, FR-028). */
export default class IntakeSeries {
  readonly #days: readonly IntakeDay[];

  constructor(days: readonly IntakeDay[]) {
    this.#days = days;
  }

  /** Whether the energy is between 90% and 110% of the target; null without both. */
  static inside({ intake, target }: IntakeDay): boolean | null {
    if (intake === null || target === null || target.calories <= 0) {
      return null;
    }
    const share = intake.calories / target.calories;
    return share >= lowest && share <= highest;
  }

  /** The days that ended. The open one enters no mean (029/FR-052). */
  finished(today: string): IntakeSeries {
    return new IntakeSeries(this.#days.filter(({ localDay }) => localDay < today));
  }

  mean(): IntakeMean {
    return IntakeSeries.#mean(this.#days);
  }

  /** The day still open is left out: it is not outside the range, it is unfinished. */
  adherence(today: string): TargetAdherence {
    const compared = this.#days.filter(({ localDay }) => localDay < today)
      .map(IntakeSeries.inside).filter((inside) => inside !== null);
    return { compared: compared.length, inside: compared.filter(Boolean).length };
  }

  /** One mean per week, Monday first; the first and the last week may be shorter. */
  weeks(): (IntakeMean & { readonly from: string; readonly to: string })[] {
    const weeks = new Map<string, IntakeDay[]>();
    this.#days.forEach((day) => {
      const monday = LocalDayMath.weekOf(day.localDay)[0]!;
      weeks.set(monday, [...weeks.get(monday) ?? [], day]);
    });
    return [...weeks.values()].map((days) => ({
      from: days[0]!.localDay, to: days.at(-1)!.localDay, ...IntakeSeries.#mean(days),
    }));
  }

  /** The mean of each weekday, Monday first. */
  weekdays(): IntakeMean[] {
    return Array.from({ length: 7 }, (_unused, weekday) => IntakeSeries.#mean(
      this.#days.filter(({ localDay }) => (
        LocalDayMath.weekOf(localDay)[weekday] === localDay
      )),
    ));
  }

  static #mean(days: readonly IntakeDay[]): IntakeMean {
    const logged = days.flatMap(({ intake }) => (intake === null ? [] : [intake]));
    const water = days.flatMap(({ waterMl }) => (waterMl === null ? [] : [waterMl]));
    const of = (key: keyof MacroAmounts, places: number): number => (
      average(logged.map((intake) => intake[key]), places) ?? 0
    );
    return {
      days: logged.length,
      mean: logged.length === 0 ? null : {
        calories: of('calories', 0),
        protein: of('protein', 1),
        carbohydrate: of('carbohydrate', 1),
        fat: of('fat', 1),
      },
      waterDays: water.length,
      waterMl: average(water, 0),
    };
  }
}
