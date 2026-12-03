import { scheduleFrequency, startCycle, type OpenCycle } from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export const protocolScreen = 'protocol' as const;

export async function scheduleWeekly(
  weekdays: string[],
  locale: Locale,
): Promise<{ scheduled: boolean; code: string | null }> {
  const result = await scheduleFrequency(
    { frequency: 'weekly', weekdays },
    async () => undefined,
    locale,
  );
  if (result.status === 'rejected') {
    return { scheduled: false, code: result.error.code };
  }
  return { scheduled: true, code: null };
}

export async function openAnotherCycle(
  existing: OpenCycle | null,
  input: { substanceId: string; memberId: string },
  locale: Locale,
): Promise<{ opened: boolean; code: string | null }> {
  const result = await startCycle(
    existing,
    { ...input, path: 'protocol' },
    async () => undefined,
    locale,
  );
  if (result.status === 'rejected') {
    return { opened: false, code: result.error.code };
  }
  return { opened: true, code: null };
}
