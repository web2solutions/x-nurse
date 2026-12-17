/** What the member writes about themselves, in their own words (014/FR-040). */
export type NutritionAssessment = {
  readonly history: string;
  readonly allergies: string;
  readonly restrictions: string;
  readonly routine: string;
  readonly reason: string;
};

export type StoredAssessment = NutritionAssessment & { readonly updatedOn: string };
