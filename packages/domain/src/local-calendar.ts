/** Calendar day of an instant in the group's time zone, as YYYY-MM-DD. */
export default class LocalCalendar {
  readonly #format: Intl.DateTimeFormat;

  readonly #clock: Intl.DateTimeFormat;

  constructor(timeZone: string) {
    this.#format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    // hourCycle h23: midnight reads as 00, never as 24 (001/FR-038 window end check).
    this.#clock = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  }

  dayOf(instant: Date): string {
    const parts = this.#format.formatToParts(instant);
    const read = (type: Intl.DateTimeFormatPartTypes) => (
      parts.find((part) => part.type === type)?.value ?? ''
    );
    return `${read('year')}-${read('month')}-${read('day')}`;
  }

  /** The local wall time of an instant, as HH:MM (001/FR-038). */
  timeOf(instant: Date): string {
    const parts = this.#clock.formatToParts(instant);
    const read = (type: Intl.DateTimeFormatPartTypes) => (
      parts.find((part) => part.type === type)?.value ?? ''
    );
    return `${read('hour')}:${read('minute')}`;
  }

  /** Whether the runtime knows the IANA time zone name. */
  static knows(timeZone: string): boolean {
    try {
      return timeZone.length > 0
        && new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone.length > 0;
    } catch {
      // Expected: this is no name of a time zone.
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
