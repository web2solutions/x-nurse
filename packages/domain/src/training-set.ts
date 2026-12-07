/**
 * Set field rules (007/FR-003): load 0 to 1000 kg with at most three decimal places, reps an
 * integer from 0 to 100, an optional RPE integer from 1 to 10, and an optional rest in whole
 * seconds from 0 to 86400.
 */
export default class SetRules {
  static readonly loadMax = 1000;

  static readonly repsMax = 100;

  static readonly restMax = 86400;

  static #threeDecimals(value: number): boolean {
    return Number.isFinite(value) && Math.round(value * 1000) === value * 1000;
  }

  /** The fields that fail the set rules, empty when the set is valid. */
  static invalidFields(set: {
    exerciseName: string;
    loadKg: number;
    reps: number;
    kind: string;
    rpe?: number | null | undefined;
    restSeconds?: number | null | undefined;
  }): string[] {
    const fields: string[] = [];
    const name = set.exerciseName.trim();
    if (name.length === 0 || name.length > 120) {
      fields.push('exerciseName');
    }
    if (!SetRules.#threeDecimals(set.loadKg) || set.loadKg < 0 || set.loadKg > SetRules.loadMax) {
      fields.push('loadKg');
    }
    if (!Number.isInteger(set.reps) || set.reps < 0 || set.reps > SetRules.repsMax) {
      fields.push('reps');
    }
    if (!['work', 'warm-up', 'drop', 'failure'].includes(set.kind)) {
      fields.push('kind');
    }
    if (set.rpe !== undefined && set.rpe !== null
      && (!Number.isInteger(set.rpe) || set.rpe < 1 || set.rpe > 10)) {
      fields.push('rpe');
    }
    const restBad = set.restSeconds !== undefined && set.restSeconds !== null
      && (!Number.isInteger(set.restSeconds)
        || set.restSeconds < 0
        || set.restSeconds > SetRules.restMax);
    if (restBad) {
      fields.push('restSeconds');
    }
    return fields;
  }
}
