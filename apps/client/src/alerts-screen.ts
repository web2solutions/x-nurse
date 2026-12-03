import {
  dayFeed, deliverPush, type DayFact, type DeviceRegistration,
} from '@x-nurse/domain';

export const feedScreen = 'feed' as const;

export type AlertPreference = {
  enabled: boolean;
  windowStart: string;
  windowEnd: string;
};

export function openDay(events: readonly DayFact[], day: string): string[] {
  return dayFeed(events, day);
}

export function deliverAlert(
  preference: AlertPreference,
  now: string,
  devices: readonly DeviceRegistration[],
): { delivered: string[] } {
  if (!preference.enabled || now < preference.windowStart || now > preference.windowEnd) {
    return { delivered: [] };
  }
  return { delivered: deliverPush(devices, []).delivered };
}
