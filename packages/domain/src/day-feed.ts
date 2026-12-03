export const dayFactKinds = ['reconstituted', 'dose confirmed', 'protocol activated'] as const;

export type DayFact = { kind: string; localDay: string };

export function dayFeed(events: readonly DayFact[], day: string): string[] {
  return events.filter((event) => event.localDay === day).map((event) => event.kind);
}
