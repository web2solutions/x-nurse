/** The four profile activity levels; the enum is not rewritten (008/FR-006). */
export const profileActivities = ['sedentary', 'moderate', 'active', 'athlete'] as const;

export type ProfileActivity = (typeof profileActivities)[number];

/** Default factor per profile level, used until the member edits it (008/FR-006). */
export const activityFactorDefaults: Readonly<Record<ProfileActivity, number>> = {
  sedentary: 1.2,
  moderate: 1.55,
  active: 1.725,
  athlete: 1.9,
};

export type FactorSettings = {
  readonly factor: number;
  readonly edited: boolean;
};

export type FactorEdit =
  | { readonly ok: true; readonly settings: FactorSettings }
  | { readonly ok: false; readonly reason: 'factor-out-of-range' };

/**
 * The nutrition activity factor (008/FR-006, T-010). It follows the profile
 * until the member edits it; an edited factor is kept across profile changes.
 * The saved factor is greater than 0 and at most 2.5.
 */
export default class ActivityFactor {
  static forProfile(activity: ProfileActivity, current: FactorSettings | null): FactorSettings {
    if (current !== null && current.edited) {
      return current;
    }
    return { factor: activityFactorDefaults[activity], edited: false };
  }

  static edit(factor: number): FactorEdit {
    if (!Number.isFinite(factor) || factor <= 0 || factor > 2.5) {
      return { ok: false, reason: 'factor-out-of-range' };
    }
    return { ok: true, settings: { factor, edited: true } };
  }
}
