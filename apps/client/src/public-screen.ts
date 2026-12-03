import { calendarFeed, protocolPage, type PublicDose } from '@x-nurse/domain';

export const publicScreen = 'public' as const;

export function openProtocol(link: {
  revoked: boolean;
  name: string;
  substances: string[];
}): { name: string; substances: string[] } | null {
  return protocolPage(link);
}

export function openCalendar(
  revoked: boolean,
  events: readonly PublicDose[],
): string | null {
  return calendarFeed({ revoked }, events);
}
