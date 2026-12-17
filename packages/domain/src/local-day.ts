const pattern = /^\d{4}-\d{2}-\d{2}$/u;

const at = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** Arithmetic on calendar days written as YYYY-MM-DD, free of any time zone. */
export default class LocalDayMath {
  /** True for a day that exists; 2026-02-30 does not. */
  static isDay(value: string): boolean {
    if (!pattern.test(value)) {
      return false;
    }
    const date = at(value);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  static shift(day: string, days: number): string {
    const date = at(day);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  /** Days from the first day to the second one. */
  static between(from: string, to: string): number {
    return Math.round((at(to).getTime() - at(from).getTime()) / 86_400_000);
  }

  /** The completed years of a person on a day; null for a birth day after it. */
  static completedYears(birthDay: string, day: string): number | null {
    if (!LocalDayMath.isDay(birthDay) || birthDay > day) {
      return null;
    }
    const years = Number(day.slice(0, 4)) - Number(birthDay.slice(0, 4));
    return day.slice(5) >= birthDay.slice(5) ? years : years - 1;
  }

  /** The seven days, Monday first, of the week the day belongs to. */
  static weekOf(day: string): string[] {
    const sinceMonday = (at(day).getUTCDay() + 6) % 7;
    return Array.from({ length: 7 }, (_unused, index) => (
      LocalDayMath.shift(day, index - sinceMonday)
    ));
  }
}
