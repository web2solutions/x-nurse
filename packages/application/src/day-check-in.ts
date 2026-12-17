/** How a day went, as the member felt it (014/FR-060). Null is an answer not given. */
export type DayCheckIn = {
  readonly localDay: string;
  /** From 1 to 5. */
  readonly hunger: number | null;
  readonly energy: number | null;
  readonly digestion: number | null;
  readonly sleepHours: number | null;
  readonly note: string;
};
