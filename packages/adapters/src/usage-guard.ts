/**
 * Maps the refusal of the usage_logs_within_total trigger to false, so a store can answer that
 * an entry would pass the item's total instead of failing. Other errors still throw.
 */
export default class UsageGuard {
  static async within(work: () => Promise<unknown>): Promise<boolean> {
    try {
      await work();
      return true;
    } catch (error) {
      if (UsageGuard.#overRemaining(error)) {
        return false;
      }
      throw error;
    }
  }

  static #overRemaining(error: unknown): boolean {
    const { parent } = (error ?? {}) as { parent?: { message?: string } };
    return parent?.message?.includes('usage_over_remaining') === true;
  }
}
