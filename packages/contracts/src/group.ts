import { z } from 'zod';

/** The group's settings (XNU-81, 001/FR-003, NFR-003, decision 0010). */

export const groupSettingsSchema = z.object({
  name: z.string().max(80),
  timeZone: z.string().min(1).max(64),
  confirmationMode: z.enum(['manual', 'assume']),
});

export type GroupSettings = z.infer<typeof groupSettingsSchema>;

export const groupExportRequestSchema = z.object({
  password: z.string().min(1).max(1024).optional(),
  idToken: z.string().min(1).max(4096).optional(),
}).refine((value) => Boolean(value.password || value.idToken), {
  message: 'password or idToken',
});

export const groupExportLinkSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.iso.datetime(),
});

const exportRows = z.array(z.record(z.string(), z.unknown()));

export const groupExportPayloadSchema = z.object({
  groupId: z.string(),
  exportedAt: z.string(),
  members: z.array(z.object({
    id: z.string(),
    name: z.string(),
    role: z.string(),
  })),
  files: z.array(z.object({
    id: z.string(),
    kind: z.string(),
    contentType: z.string(),
    bytesBase64: z.string(),
  })),
  records: z.object({
    group: exportRows,
    inventoryItems: exportRows,
    usageLogs: exportRows,
    protocols: exportRows,
    scheduledDoses: exportRows,
    doseAdjustments: exportRows,
    purchaseOrders: exportRows,
    purchaseOrderItems: exportRows,
    labResults: exportRows,
    labResultValues: exportRows,
    memberWeights: exportRows,
    progressPhotos: exportRows,
    profiles: exportRows,
    routines: exportRows,
    routineDays: exportRows,
    routineExercises: exportRows,
    trainingSessions: exportRows,
    trainingSets: exportRows,
    trainingPreferences: exportRows,
    weightRecords: exportRows,
    follows: exportRows,
    sessionPosts: exportRows,
    sessionComments: exportRows,
    sessionReactions: exportRows,
    diaryEntries: exportRows,
    nutritionSettings: exportRows,
    measurements: exportRows,
    ownFoods: exportRows,
    favoriteFoods: exportRows,
    avoidedFoods: exportRows,
    homeFoods: exportRows.default([]),
    memberMeasures: exportRows,
    savedMeals: exportRows,
    savedMealItems: exportRows,
    savedMealDiets: exportRows,
    waterEntries: exportRows,
    nutritionGoals: exportRows,
    recordedTargets: exportRows,
    nutritionAssessments: exportRows,
    planItems: exportRows,
    /** An export made before the plan kept its dishes does not have them (029/FR-021). */
    plannedDishes: exportRows.default([]),
    planOutcomes: exportRows,
    shoppingTicks: exportRows,
    dayCheckIns: exportRows,
    nutritionReminders: exportRows,
    timelineMarks: exportRows,
    memberDietChoices: exportRows,
    prescriptionSuggestions: exportRows,
    prescriptionAcceptances: exportRows,
    nutritionGrants: exportRows,
    nutritionGrantReads: exportRows,
    routineActivations: exportRows,
    routineWindows: exportRows,
    injectionSites: exportRows,
    injectionGroups: exportRows,
    coachAccounts: exportRows,
    coachLinks: exportRows,
    mealPhotoAccess: exportRows,
    memberPosts: exportRows,
    cycleEstimates: exportRows,
  }),
});

export const groupPaths = {
  settings: '/v1/app/group',
  export: '/v1/app/group/export',
  exportDownload: '/v1/app/group/export/:token',
} as const;
