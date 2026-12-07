import { LocalCalendar } from '@x-nurse/domain';

import type { LocalDay } from './training-sessions';

/** The member's local day in their sign-up time zone (007/FR-012). */
export default function localDayIn(timeZone: string): LocalDay {
  const calendar = new LocalCalendar(timeZone);
  return (now) => calendar.dayOf(now);
}
