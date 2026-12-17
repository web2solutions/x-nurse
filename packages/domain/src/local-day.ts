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

  /** The seven days, Monday first, of the week the day belongs to. */
  static weekOf(day: string): string[] {
    const sinceMonday = (at(day).getUTCDay() + 6) % 7;
    return Array.from({ length: 7 }, (_unused, index) => (
      LocalDayMath.shift(day, index - sinceMonday)
    ));
  }
}
