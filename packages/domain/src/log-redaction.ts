/**
 * Log redaction for training (007/FR-011, NFR-002): application logs carry the action and the
 * record id, never a load, reps, rest, plates, RPE, or body weight. Any field whose name names
 * one of those is dropped before the entry is written.
 */
export default class LogRedaction {
  static readonly #sensitive = /load|reps|rest|plate|rpe|weight|measurement|meal/iu;

  redact(entry: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(entry)
        .filter(([key]) => !LogRedaction.#sensitive.test(key))
        .map(([key, value]) => [key, this.#redactValue(value)]),
    );
  }

  #redactValue(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.#redactValue(item));
    }
    if (value !== null && typeof value === 'object') {
      return this.redact(value as Record<string, unknown>);
    }
    return value;
  }
}
