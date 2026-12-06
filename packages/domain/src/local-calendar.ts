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
}
