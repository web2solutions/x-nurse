/**
 * Program and routine structure rules (007/FR-001, FR-002): a day has at least one line, an
 * exercise name has at most 120 characters, the set count is at least 1, and the rep range has
 * both ends at least 1 with the low end not above the high end.
 */
type ProgramLine = {
  exerciseName: string;
  setCount: number;
  repLow: number;
  repHigh: number;
  restSeconds: number | null;
};

type ProgramPlan = {
  days: readonly { label: string; lines: readonly ProgramLine[] }[];
};

export default class ProgramRules {
  static readonly nameMax = 120;

  static #lineFields(line: ProgramLine): string[] {
    const name = line.exerciseName.trim();
    if (name.length === 0 || name.length > ProgramRules.nameMax) {
      return ['exerciseName'];
    }
    if (!Number.isInteger(line.setCount) || line.setCount < 1) {
      return ['setCount'];
    }
    const low = Number.isInteger(line.repLow) && line.repLow >= 1;
    const high = Number.isInteger(line.repHigh) && line.repHigh >= 1;
    if (!low || !high || line.repLow > line.repHigh) {
      return ['repLow', 'repHigh'];
    }
    const restBad = line.restSeconds !== null
      && (!Number.isInteger(line.restSeconds) || line.restSeconds < 0);
    return restBad ? ['restSeconds'] : [];
  }

  /** The fields that fail the structure rules, empty when the plan is valid. */
  static invalidFields(plan: ProgramPlan): string[] {
    if (plan.days.length === 0) {
      return ['days'];
    }
    if (plan.days.some((day) => day.lines.length === 0)) {
      return ['lines'];
    }
    const badLine = plan.days
      .flatMap((day) => day.lines)
      .find((line) => ProgramRules.#lineFields(line).length > 0);
    return badLine ? ProgramRules.#lineFields(badLine) : [];
  }
}
