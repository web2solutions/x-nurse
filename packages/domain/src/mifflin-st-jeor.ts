import Rounding from './rounding';

export type BiologicalSex = 'male' | 'female' | 'other';

export type MifflinInput = {
  readonly biologicalSex: BiologicalSex;
  readonly birthDay: string | null;
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  readonly localDay: string;
};

export type MifflinMissing = 'biologicalSex' | 'dateOfBirth' | 'height' | 'weight';

export type MifflinResult =
  | { readonly ok: true; readonly rate: number }
  | { readonly ok: false; readonly missing: readonly MifflinMissing[] };

/**
 * Mifflin-St Jeor, 1990 (008/FR-005, T-008). Computed only for male and
 * female with age, height, and weight present; `other` is never mapped to
 * male and no number is invented. The rate is rounded to one decimal, halves
 * away from zero.
 */
export default class MifflinStJeor {
  static basalRate(input: MifflinInput): MifflinResult {
    const missing: MifflinMissing[] = [];
    if (input.biologicalSex === 'other') {
      missing.push('biologicalSex');
    }
    const age = input.birthDay === null
      ? null
      : MifflinStJeor.completedYears(input.birthDay, input.localDay);
    if (age === null) {
      missing.push('dateOfBirth');
    }
    if (input.heightCm === null || input.heightCm <= 0) {
      missing.push('height');
    }
    if (input.weightKg === null || input.weightKg <= 0) {
      missing.push('weight');
    }
    if (missing.length > 0) {
      return { ok: false, missing };
    }
    const base = (10 * (input.weightKg as number))
      + (6.25 * (input.heightCm as number))
      - (5 * (age as number));
    const rate = input.biologicalSex === 'male' ? base + 5 : base - 161;
    return { ok: true, rate: Rounding.halfAwayFromZero(rate, 1) };
  }

  /** Completed years on the local day; null when the birth day is invalid or in the future. */
  private static completedYears(birthDay: string, localDay: string): number | null {
    const birth = MifflinStJeor.parseDay(birthDay);
    const day = MifflinStJeor.parseDay(localDay);
    if (birth === null || day === null || birth.getTime() > day.getTime()) {
      return null;
    }
    let years = day.getUTCFullYear() - birth.getUTCFullYear();
    const birthdayPassed = day.getUTCMonth() > birth.getUTCMonth()
      || (day.getUTCMonth() === birth.getUTCMonth() && day.getUTCDate() >= birth.getUTCDate());
    if (!birthdayPassed) {
      years -= 1;
    }
    return years < 0 ? null : years;
  }

  private static parseDay(day: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!match) {
      return null;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const date = Number(match[3]);
    if (month < 1 || month > 12 || date < 1 || date > 31) {
      return null;
    }
    return new Date(Date.UTC(year, month - 1, date));
  }
}
