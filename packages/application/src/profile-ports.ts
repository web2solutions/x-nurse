/** Ports of the member's own profile (XNU-98, 001/FR-002, decision 0012). */

export type BiologicalSex = 'male' | 'female' | 'other';

export type ActivityLevel = 'sedentary' | 'moderate' | 'active' | 'athlete';

export type TrainingType = 'weight_training' | 'cardio' | 'mixed' | 'none';

export type Profile = {
  /** The member's name; the group's member list shows the same value. */
  name: string;
  lakeConsent?: boolean | undefined;
  contactEmail: string | null;
  mobilePhone: string | null;
  weightKg: number | null;
  heightCm: number | null;
  biologicalSex: BiologicalSex | null;
  /** YYYY-MM-DD. */
  dateOfBirth: string | null;
  activityLevel: ActivityLevel | null;
  trainingType: TrainingType | null;
  goals: string;
  healthNotes: string;
};

export interface ProfileStore {
  /**
   * The member's profile; a member who never saved one reads as their name with empty fields.
   * Null when the member does not belong to the account. The account scopes the row policy.
   */
  profile(accountId: string, memberId: string): Promise<Profile | null>;
  /** Saves the profile and the member's name in one transaction; false when the member is gone. */
  save(accountId: string, memberId: string, profile: Profile, at: Date): Promise<boolean>;
}
