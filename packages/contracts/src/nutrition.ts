import { z } from 'zod';

/** Nutrition contracts (008): member routes, operator routes, and the public food page. */

const text = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(64);
const localDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const portionUnits = ['g', 'oz', 'lb', 'scoop', 'unit'] as const;
export const servingUnits = ['g', 'scoop', 'unit'] as const;
export const foodCategories = [
  'Carnes',
  'Laticínios',
  'Grãos',
  'Frutas',
  'Vegetais',
  'Leguminosas',
  'Oleaginosas',
  'Óleos e Gorduras',
  'Bebidas',
  'Doces',
  'Frutos do Mar',
  'Outros',
  'Suplementos',
] as const;
export const nutritionGoals = ['lose-fat', 'maintain', 'gain-muscle'] as const;
export const biologicalSexes = ['male', 'female', 'other'] as const;
export const profileActivities = ['sedentary', 'moderate', 'active', 'athlete'] as const;
export const estimateStates = ['pending', 'accepted'] as const;

const nutrientsSchema = z.record(z.string(), z.number().nullable());

// Member inputs.

export const diaryLogSchema = z.object({
  foodId: id,
  quantity: z.number().positive().max(100_000),
  unit: z.enum(portionUnits),
  // A meal is logged for the caller's own account; a different member refuses the
  // write instead of creating one (008/AC-015.3).
  memberId: id.optional(),
});

export const diaryEditSchema = z.object({ grams: z.number().positive().max(100_000) });

export const settingsPatchSchema = z.object({
  factor: z.number().positive().max(2.5).optional(),
  goal: z.enum(nutritionGoals).optional(),
  adjustmentKcal: z.number().int().min(-2_000).max(2_000)
    .optional(),
  proteinRatePerKg: z.number().positive().max(10).optional(),
  fatShare: z.number().min(0).max(1).optional(),
}).refine((patch) => Object.values(patch).some((value) => value !== undefined));

export const profileInputSchema = z.object({
  biologicalSex: z.enum(biologicalSexes).nullable(),
  birthDay: localDay.nullable(),
  heightCm: z.number().positive().max(300).nullable(),
  activity: z.enum(profileActivities).nullable(),
});

export const measurementInputSchema = z.object({
  waistCm: z.number().nullable().optional(),
  neckCm: z.number().nullable().optional(),
  hipCm: z.number().nullable().optional(),
  chestMm: z.number().nullable().optional(),
  midaxillaryMm: z.number().nullable().optional(),
  tricepsMm: z.number().nullable().optional(),
  subscapularMm: z.number().nullable().optional(),
  abdomenMm: z.number().nullable().optional(),
  suprailiacMm: z.number().nullable().optional(),
  thighMm: z.number().nullable().optional(),
});

export const measurementSaveSchema = z.object({
  values: measurementInputSchema,
  manualBodyFatPercent: z.number().min(0).max(100).nullable()
    .optional(),
});

// Operator inputs.

export const foodDraftSchema = z.object({
  namePt: text(200).nullable(),
  nameEn: text(200).nullable(),
  category: z.enum(foodCategories),
  servingUnit: z.enum(servingUnits).nullable(),
  servingSizeGrams: z.number().positive().max(100_000).nullable(),
  nutrients: nutrientsSchema,
}).refine((draft) => draft.namePt !== null || draft.nameEn !== null);

export const foodPatchSchema = z.object({
  namePt: text(200).nullable().optional(),
  nameEn: text(200).nullable().optional(),
}).refine((patch) => patch.namePt !== undefined || patch.nameEn !== undefined);

export const confirmFoodFieldSchema = z.object({
  field: text(40).min(1),
  chosen: z.enum(['working', 'snapshot']),
});

export const estimateInputSchema = z.object({
  nutrient: text(40).min(1),
  value: z.number(),
  minimum: z.number(),
  maximum: z.number(),
});

// Member views.

export const foodViewSchema = z.object({
  id,
  namePt: z.string().nullable(),
  nameEn: z.string().nullable(),
  category: z.string(),
  retired: z.boolean(),
  flags: z.array(z.string()),
  servingUnit: z.string().nullable(),
  servingSizeGrams: z.number().nullable(),
  servingMarkedDefault: z.boolean(),
  snapshotServingUnit: z.string().nullable(),
  snapshotServingSizeGrams: z.number().nullable(),
  confirmedFields: z.array(z.string()),
  snapshot: nutrientsSchema,
  working: nutrientsSchema,
});

export const foodListSchema = z.object({ foods: z.array(foodViewSchema) });

export const diaryEntryViewSchema = z.object({
  id,
  foodId: id,
  foodName: z.string().nullable(),
  grams: z.number(),
  nutrients: nutrientsSchema,
});

export const diaryListSchema = z.object({
  localDay,
  entries: z.array(diaryEntryViewSchema),
});

export const settingsViewSchema = z.object({
  factor: z.number(),
  factorEdited: z.boolean(),
  goal: z.enum(nutritionGoals),
  adjustmentKcal: z.number().int(),
  proteinRatePerKg: z.number(),
  fatShare: z.number(),
});

export const profileViewSchema = z.object({
  biologicalSex: z.enum(biologicalSexes).nullable(),
  birthDay: localDay.nullable(),
  heightCm: z.number().nullable(),
  activity: z.enum(profileActivities).nullable(),
});

export const targetViewSchema = z.object({
  settings: settingsViewSchema,
  profile: profileViewSchema,
  weightKg: z.number().nullable(),
  weightDay: localDay.nullable(),
  basalRate: z.number().nullable(),
  missing: z.array(z.string()),
  target: z.object({
    dayCalories: z.number(),
    proteinGrams: z.number(),
    fatGrams: z.number(),
    carbohydrateGrams: z.number(),
    inconsistent: z.boolean(),
  }).nullable(),
});

export const measurementViewSchema = z.object({
  localDay,
  values: z.record(z.string(), z.number().nullable()),
  manualBodyFatPercent: z.number().nullable(),
});

export const bodyFatResultSchema = z.object({
  formula: z.string(),
  percent: z.number(),
  leanMassKg: z.number().nullable(),
});

export const bodyFatViewSchema = z.object({ results: z.array(bodyFatResultSchema) });

export const nutritionExportSchema = z.object({
  diary: z.array(z.object({
    id,
    localDay,
    foodId: id,
    grams: z.number(),
    nutrients: nutrientsSchema,
  })),
  settings: settingsViewSchema.nullable(),
  measurements: z.array(z.object({
    localDay,
    values: z.record(z.string(), z.number().nullable()),
    manualBodyFatPercent: z.number().nullable(),
  })),
});

// Operator views.

export const estimateViewSchema = z.object({
  nutrient: z.string(),
  value: z.number(),
  minimum: z.number(),
  maximum: z.number(),
  state: z.enum(estimateStates),
  label: z.literal('estimate'),
});

export const provenanceFieldSchema = z.object({
  field: z.string(),
  working: z.number().nullable(),
  snapshot: z.number().nullable(),
  confirmed: z.boolean(),
  conflict: z.boolean(),
  gap: z.boolean(),
  /** Who confirmed and when (decision 0019 item 14); null before the author was recorded. */
  confirmedBy: z.string().nullable(),
  confirmedAt: z.string().nullable(),
});

export const provenanceSchema = z.object({
  fields: z.array(provenanceFieldSchema),
  flags: z.array(z.string()),
  estimates: z.array(estimateViewSchema),
  servingMarkedDefault: z.boolean(),
  origin: z.enum(['manual', 'imported']),
});

export const adminFoodListSchema = z.object({ foods: z.array(foodViewSchema) });

// Public page views.

export const publicFoodValueSchema = z.object({
  kind: z.enum(['working', 'snapshot', 'estimate', 'confirmed', 'default']),
  value: z.union([z.number(), z.string()]),
});

export const publicFoodFieldSchema = z.object({
  field: z.string(),
  values: z.array(publicFoodValueSchema),
  gap: z.boolean(),
  conflict: z.boolean(),
});

export const foodPageSchema = z.object({
  noindex: z.boolean(),
  listed: z.boolean(),
  namePt: z.string().nullable(),
  nameEn: z.string().nullable(),
  nameGaps: z.array(z.string()),
  category: z.string(),
  fields: z.array(publicFoodFieldSchema),
});

/** Energy and macronutrients in 100 g. */
export const foodMacrosSchema = z.object({
  calories: z.number(), protein: z.number(), carbohydrate: z.number(), fat: z.number(),
});

/** A row of the public food bank: names, category, and macronutrients; no source key. */
export const publicFoodSummarySchema = z.object({
  id: z.string(),
  namePt: z.string().nullable(),
  nameEn: z.string().nullable(),
  category: z.enum(foodCategories),
  /** Null when one of the four values is missing or cannot be shown yet. */
  macros: foodMacrosSchema.nullable().default(null),
});

export const publicFoodListSchema = z.object({
  foods: z.array(publicFoodSummarySchema),
});

export const nutritionSitemapSchema = z.object({ entries: z.array(z.string()) });

export const nutritionPaths = {
  memberFoods: '/v1/app/nutrition/foods',
  memberDiary: '/v1/app/nutrition/diary',
  memberDiaryEntry: '/v1/app/nutrition/diary/:id',
  memberSharedDiary: '/v1/app/nutrition/shared/:id/diary',
  memberTarget: '/v1/app/nutrition/target',
  memberSettings: '/v1/app/nutrition/settings',
  memberProfile: '/v1/app/nutrition/profile',
  memberMeasurements: '/v1/app/nutrition/measurements',
  memberBodyFat: '/v1/app/nutrition/body-fat',
  memberExport: '/v1/app/nutrition/export',
  memberData: '/v1/app/nutrition/data',
  adminFoods: '/v1/admin/nutrition/foods',
  adminFood: '/v1/admin/nutrition/foods/:id',
  adminFoodCalories: '/v1/admin/nutrition/foods/:id/calories',
  adminFoodCatalog: '/v1/admin/nutrition/foods/:id/catalog-product',
  adminFoodRetire: '/v1/admin/nutrition/foods/:id/retire',
  adminFoodConfirm: '/v1/admin/nutrition/foods/:id/confirm',
  adminFoodProvenance: '/v1/admin/nutrition/foods/:id/provenance',
  adminFoodEstimates: '/v1/admin/nutrition/foods/:id/estimates',
  adminFoodEstimateAccept: '/v1/admin/nutrition/foods/:id/estimates/:nutrient/accept',
  publicFoods: '/v1/public/alimentos',
  publicFood: '/v1/public/alimentos/:id',
  publicNutritionSitemap: '/v1/public/nutrition/sitemap',
} as const;

/** Fills `:name` segments of a nutrition path; parameter names may be camelCase. */
export const nutritionPath = (path: string, params: Record<string, string>): string => path.replace(
  /:([a-zA-Z]+)/gu,
  (_, name: string) => encodeURIComponent(params[name] ?? ''),
);

export type FoodMacros = z.infer<typeof foodMacrosSchema>;
export type PublicFoodSummary = z.infer<typeof publicFoodSummarySchema>;
export type FoodView = z.infer<typeof foodViewSchema>;
export type DiaryEntryView = z.infer<typeof diaryEntryViewSchema>;
export type SettingsView = z.infer<typeof settingsViewSchema>;
export type ProfileView = z.infer<typeof profileViewSchema>;
export type TargetView = z.infer<typeof targetViewSchema>;
export type MeasurementView = z.infer<typeof measurementViewSchema>;
export type BodyFatResultView = z.infer<typeof bodyFatResultSchema>;
export type EstimateView = z.infer<typeof estimateViewSchema>;
export type ProvenanceView = z.infer<typeof provenanceSchema>;
export type FoodPage = z.infer<typeof foodPageSchema>;
export type NutritionExportView = z.infer<typeof nutritionExportSchema>;
export type DiaryLogInput = z.infer<typeof diaryLogSchema>;
export type SettingsPatchInput = z.infer<typeof settingsPatchSchema>;
export type ProfileInput = z.infer<typeof profileInputSchema>;
export type MeasurementSaveInput = z.infer<typeof measurementSaveSchema>;
export type FoodDraftInput = z.infer<typeof foodDraftSchema>;
export type FoodPatchInput = z.infer<typeof foodPatchSchema>;
export type ConfirmFoodFieldInput = z.infer<typeof confirmFoodFieldSchema>;
export type EstimateInput = z.infer<typeof estimateInputSchema>;
