/**
 * Device alert preferences and the dose-window rule (001/FR-047, AC-047.1): an alert fires
 * only when the account turned alerts on, the local moment sits inside the time window, and
 * the dose's window — its local due time minus the lead — already opened.
 */

export type AlertPreference = {
  enabled: boolean;
  /** Local 'HH:MM' bounds; a window whose start passes its end wraps past midnight. */
  windowStart: string;
  windowEnd: string;
  /** Minutes before the dose time when the alert window opens. */
  leadMinutes: number;
};

export const alertTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/u;

export const alertLeadBounds = { min: 1, max: 240 } as const;

/** What an account that never saved a preference has: alerts off (AC-047.1). */
export const defaultAlertPreference: AlertPreference = {
  enabled: false,
  windowStart: '08:00',
  windowEnd: '22:00',
  leadMinutes: 15,
};

export type AlertPreferenceInput = {
  enabled: boolean;
  windowStart: string;
  windowEnd: string;
  leadMinutes: number;
};

/** The invalid fields of a preference write; an empty list means the write may proceed. */
export function alertPreferenceErrors(input: AlertPreferenceInput): string[] {
  const errors: string[] = [];
  if (typeof input.enabled !== 'boolean') errors.push('enabled');
  if (!alertTimePattern.test(input.windowStart)) errors.push('windowStart');
  if (!alertTimePattern.test(input.windowEnd)) errors.push('windowEnd');
  if (!Number.isInteger(input.leadMinutes)
    || input.leadMinutes < alertLeadBounds.min
    || input.leadMinutes > alertLeadBounds.max) {
    errors.push('leadMinutes');
  }
  return errors;
}

/** Whether a local 'HH:MM' moment falls inside the window (AC-047.1: off never allows). */
export function alertWindowAllows(preference: AlertPreference, localTime: string): boolean {
  if (!preference.enabled) return false;
  const { windowStart: start, windowEnd: end } = preference;
  if (start === end) return true;
  if (start < end) return localTime >= start && localTime <= end;
  return localTime >= start || localTime <= end;
}

const zoneFormat = (timeZone: string) => new Intl.DateTimeFormat('en-US', {
  timeZone,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const readPart = (parts: Intl.DateTimeFormatPart[], type: string): number => Number(
  parts.find((part) => part.type === type)?.value ?? '0',
);

/** The zone's wall-clock reading of an instant, as if it were UTC milliseconds. */
function wallClockMs(instant: number, timeZone: string): number {
  const parts = zoneFormat(timeZone).formatToParts(new Date(instant));
  // ICU reports midnight as hour 24 with h23; the day it prints is still the previous one.
  const hour = readPart(parts, 'hour') % 24;
  return Date.UTC(
    readPart(parts, 'year'),
    readPart(parts, 'month') - 1,
    readPart(parts, 'day'),
    hour,
    readPart(parts, 'minute'),
    readPart(parts, 'second'),
  );
}

/** The zone offset in milliseconds at an instant (two readings settle any DST edge). */
function zoneOffsetMs(instant: number, timeZone: string): number {
  const seconds = Math.floor(instant / 1000) * 1000;
  return wallClockMs(seconds, timeZone) - seconds;
}

/** The UTC instant a local 'HH:MM' of a local day happens in the zone. */
export function localInstant(day: string, time: string, timeZone: string): Date {
  const naive = Date.parse(`${day}T${time}:00Z`);
  const first = naive - zoneOffsetMs(naive, timeZone);
  return new Date(naive - zoneOffsetMs(first, timeZone));
}

/** The local 'HH:MM' of an instant in the zone — what the window check compares. */
export function localTimeOf(instant: Date, timeZone: string): string {
  const parts = zoneFormat(timeZone).formatToParts(instant);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(readPart(parts, 'hour') % 24)}:${pad(readPart(parts, 'minute'))}`;
}

/** Whether the dose's alert window already opened: due local time minus the lead (FR-047). */
export function doseWindowOpened(
  dueOn: string,
  dueTime: string,
  leadMinutes: number,
  now: Date,
  timeZone: string,
): boolean {
  return localInstant(dueOn, dueTime, timeZone).getTime() - leadMinutes * 60_000 <= now.getTime();
}
