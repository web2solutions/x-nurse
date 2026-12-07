/** Calendar day of an instant in the group's time zone, as YYYY-MM-DD. */
export default class LocalCalendar {
  readonly #format: Intl.DateTimeFormat;

  constructor(timeZone: string) {
    this.#format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }

  dayOf(instant: Date): string {
    const parts = this.#format.formatToParts(instant);
    const read = (type: Intl.DateTimeFormatPartTypes) => (
      parts.find((part) => part.type === type)?.value ?? ''
    );
    return `${read('year')}-${read('month')}-${read('day')}`;
  }

  /** Whether the runtime knows the IANA time zone name. */
  static knows(timeZone: string): boolean {
    try {
      return timeZone.length > 0
        && new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone.length > 0;
    } catch {
      return false;
    }
  }

  /** The YYYY-MM-DD day that is `days` calendar days after `day` (negative goes back). */
  static shift(day: string, days: number): string {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }
}
