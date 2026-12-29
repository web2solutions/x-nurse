import BackendError from './backend-error';

/**
 * The diary day is the group's local day, not the UTC date (008/FR-015,
 * decision 0007). The offset is the group's time zone offset in minutes
 * (local minus UTC); resolving the IANA zone to an offset is an adapter duty.
 */
export default class GroupClock {
  static localDay(utcInstant: string, offsetMinutes: number): string {
    const instant = new Date(utcInstant);
    if (Number.isNaN(instant.getTime())) {
      throw new BackendError('internal', 'clock.invalid_instant', `invalid instant: ${utcInstant}`);
    }
    const local = new Date(instant.getTime() + (offsetMinutes * 60_000));
    return local.toISOString().slice(0, 10);
  }
}
