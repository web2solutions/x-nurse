export type PlannedDose = {
  useId: string;
  localDay: string;
  time: string;
  state: 'pending';
};

export type ScheduleInput = {
  useId: string;
  localDay: string;
  time: string;
  itemState: string;
};

const blockedItemStates = ['empty', 'discarded', 'expired', 'sealed', 'finished'];

export class ScheduleGenerator {
  readonly #existing: readonly PlannedDose[];

  constructor(existing: readonly PlannedDose[]) {
    this.#existing = existing;
  }

  /** Adds one pending dose unless the item cannot be used or the same dose is already planned. */
  plan(input: ScheduleInput): PlannedDose[] {
    if (blockedItemStates.includes(input.itemState)) {
      return [...this.#existing];
    }
    const already = this.#existing.some((dose) => (
      dose.useId === input.useId && dose.localDay === input.localDay && dose.time === input.time
    ));
    if (already) {
      return [...this.#existing];
    }
    return [...this.#existing, {
      useId: input.useId,
      localDay: input.localDay,
      time: input.time,
      state: 'pending',
    }];
  }
}
