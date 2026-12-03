export type PlannedDose = {
  useId: string;
  localDay: string;
  time: string;
  state: 'pending';
};

const blockedItemStates = ['empty', 'discarded', 'expired', 'sealed', 'finished'];

export function localCalendarDay(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) => (
    parts.find((part) => part.type === type)?.value ?? ''
  );
  return `${read('year')}-${read('month')}-${read('day')}`;
}

export function generateSchedule(
  existing: readonly PlannedDose[],
  input: {
    useId: string;
    localDay: string;
    time: string;
    itemState: string;
  },
): PlannedDose[] {
  if (blockedItemStates.includes(input.itemState)) {
    return [...existing];
  }
  const already = existing.some((dose) => (
    dose.useId === input.useId && dose.localDay === input.localDay && dose.time === input.time
  ));
  if (already) {
    return [...existing];
  }
  return [...existing, {
    useId: input.useId,
    localDay: input.localDay,
    time: input.time,
    state: 'pending',
  }];
}
