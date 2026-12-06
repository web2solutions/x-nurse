import {
  CycleGuard,
  completeProtocol,
  recordItemCycle,
  resumeProtocol,
  saveTimes,
  scheduleFrequency,
  type ListedCycle,
  type OpenCycle,
  type ProtocolRow,
} from '@x-nurse/domain';

export const protocolScreen = 'protocol' as const;

export async function scheduleWeekly(
  weekdays: string[],
): Promise<{ scheduled: boolean; code: string | null }> {
  const result = await scheduleFrequency(
    { frequency: 'weekly', weekdays },
    async () => undefined,
  );
  if (result.status === 'rejected') {
    return { scheduled: false, code: result.error.code };
  }
  return { scheduled: true, code: null };
}

export async function openAnotherCycle(
  existing: OpenCycle | null,
  input: { substanceId: string; memberId: string },
): Promise<{ opened: boolean; code: string | null }> {
  const result = await new CycleGuard(async () => undefined).start(
    existing,
    { ...input, path: 'protocol' },
  );
  if (result.status === 'rejected') {
    return { opened: false, code: result.error.code };
  }
  return { opened: true, code: null };
}

export function closeProtocol(localDay: string): ProtocolRow {
  return completeProtocol(localDay);
}

export function reopenProtocol(row: ProtocolRow): ProtocolRow {
  return resumeProtocol(row);
}

export function dropTime(times: readonly string[], time: string): string[] {
  return saveTimes(times, time);
}

export function saveItemCycle(
  existing: ListedCycle | null,
  input: {
    substanceId: string;
    memberId: string;
    linkedProtocolId: string | null;
    suggestedDose: string;
  },
): ReturnType<typeof recordItemCycle> {
  return recordItemCycle(existing, input);
}
