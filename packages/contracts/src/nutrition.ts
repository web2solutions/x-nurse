import { z } from 'zod';
import { grantReadSchema, grantSchema } from './nutrition-grant';

/** Nutrition contracts (008): member routes, operator routes, and the public food page. */

const text = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(64);
const localDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const portionUnits = ['g', 'oz', 'lb', 'scoop', 'unit'] as const;
export const servingUnits = ['g', 'scoop', 'unit'] as const;
export const foodCategories = [
  'Carnes',
  'Ovos',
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

/** The six meals of the day, in order (014/FR-001). */
export const mealSlots = [
  'breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper',
] as const;
export const nutrientUnits = ['kcal', 'g', 'mg', 'µg'] as const;

const mealSlot = z.enum(mealSlots);
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u);
/** A milligram is the least amount the database keeps. */
const grams = z.number().min(0.001).max(10_000);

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

export const diaryEditSchema = z.object({
  grams: z.number().positive().max(100_000).optional(),
  mealSlot: mealSlot.nullable().optional(),
  eatenAt: clockTime.nullable().optional(),
}).refine((edit) => Object.values(edit).some((value) => value !== undefined));

/** A food by its catalog id or by the id of the member's own food; exactly one is given. */
const foodRefShape = { foodId: z.uuid().nullable(), ownFoodId: z.uuid().nullable() };
const namesOneFood = (ref: { foodId: string | null; ownFoodId: string | null }): boolean => (
  (ref.foodId === null) !== (ref.ownFoodId === null)
);

/** One to thirty foods logged into one meal of one day, together (014/FR-002). */
export const mealLogSchema = z.object({
  localDay,
  mealSlot,
  eatenAt: clockTime.nullable(),
  items: z.array(z.object({
    ...foodRefShape,
    quantity: z.number().positive().max(100_000),
    unit: z.enum(portionUnits),
  }).refine(namesOneFood)).min(1).max(30),
});

/** Copies a meal, or the whole day when no meal is named (014/FR-009). */
export const diaryCopySchema = z.object({
  fromDay: localDay, toDay: localDay, mealSlot: mealSlot.nullable(),
});

export const diaryCopyResultSchema = z.object({
  logged: z.number().int(), ids: z.array(z.uuid()), skipped: z.array(z.string()),
});

/** Planned foods as one write left them, to undo only what it wrote (029/AC-005.4). */
const planPortion = z.object({ id: z.uuid(), grams });

/** The recipe or the saved meal a planned meal came from, and its size (029/FR-021). */
const dishRef = { recipeId: z.uuid().nullable(), savedMealId: z.uuid().nullable() };

const plannedDish = z.object({
  ...dishRef,
  scale: z.number().min(0.001).max(100),
  /** Names a dish whose recipe or saved meal is gone, so an undo gives it back. */
  name: text(200).min(1).optional(),
}).refine(({ recipeId, savedMealId, name }) => (
  (recipeId === null) !== (savedMealId === null)
    || (recipeId === null && savedMealId === null && name !== undefined)
));

/** The foods of one planned meal; none removes the meal from the plan (014/FR-041). */
export const planMealInputSchema = z.object({
  localDay,
  mealSlot,
  items: z.array(z.object({ ...foodRefShape, grams }).refine(namesOneFood)).max(30),
  /** The write is refused when the meal is no longer this. Left out, it replaces any meal. */
  expected: z.array(planPortion).max(30).optional(),
  dish: plannedDish.optional(),
});

export const planMealResultSchema = z.object({ items: z.array(planPortion) });

/** What meals had before a write, all given back at once or none (029/FR-005). */
export const planRestoreSchema = z.object({
  meals: z.array(planMealInputSchema.required({ expected: true })).min(1).max(42)
    .refine((meals) => (
      new Set(meals.map((meal) => `${meal.localDay} ${meal.mealSlot}`)).size === meals.length
    )),
});

/** Whole days copied over others: one day to several, or a week to the next (014/AC-041.2). */
export const planCopySchema = z.object({
  pairs: z.array(z.object({ fromDay: localDay, toDay: localDay })).min(1).max(7)
    .refine((pairs) => new Set(pairs.map(({ toDay }) => toDay)).size === pairs.length),
});

/** Each meal a copy changed, as it left it and as it found it (029/AC-005.4). */
export const planCopyResultSchema = z.object({
  copied: z.array(z.object({
    localDay,
    mealSlot,
    items: z.array(planPortion),
    /** Null when a food of it left the catalog, so it cannot come back. */
    before: z.object({
      items: z.array(z.object({ ...foodRefShape, grams })),
      dish: z.object({ ...dishRef, scale: z.number(), name: z.string() }).nullable(),
    }).nullable(),
  })),
});

/** The planned foods that may change to reach the target (014/FR-042). */
export const planAdjustmentInputSchema = z.object({
  localDay, ids: z.array(z.uuid()).min(1).max(180),
});

export const planPortionsInputSchema = z.object({
  localDay,
  portions: z.array(planPortion).min(1).max(180)
    .refine((portions) => new Set(portions.map((one) => one.id)).size === portions.length),
  /** The write is refused when one of these foods is gone or has other grams. */
  expected: z.array(planPortion).max(180).optional(),
});

/** The planned foods the member saw. The meal is refused when its plan is no longer this. */
const seen = { expected: z.array(planPortion).min(1).max(30).optional() };

const planOutcomes = ['eaten', 'replaced'] as const;

/** A planned meal eaten as planned, or the foods that took its place (014/FR-043). */
export const planOutcomeInputSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('eaten'),
    localDay,
    mealSlot,
    eatenAt: clockTime.nullable(),
    /** The size of the plate, from half to twice what was planned (029/FR-012). */
    scale: z.number().min(0.5).max(2).optional(),
    ...seen,
  }),
  mealLogSchema.extend({ outcome: z.literal('replaced'), ...seen }),
]);

export const shoppingTickInputSchema = z.object({
  /** Any day of the week. */
  localDay,
  key: z.string().min(1).max(260),
  ticked: z.boolean(),
});

const labelAmount = z.number().min(0).max(10_000);

/** The nutrients of one label portion (014/FR-012). */
export const ownFoodInputSchema = z.object({
  name: text(120).min(1),
  brand: text(80).min(1).nullable(),
  portionGrams: grams,
  values: z.object({
    calories: labelAmount,
    protein: labelAmount,
    carbohydrate: labelAmount,
    fat: labelAmount,
    fiber: labelAmount.nullable(),
    sodium: z.number().min(0).max(100_000).nullable(),
    calcium: z.number().min(0).max(100_000).nullable(),
  }),
  /** Absent keeps the code the food has; null removes it (021/FR-001). */
  barcode: z.string().max(32).nullable().optional(),
  /** Takes the code from the own food that has it (021/FR-003). */
  moveBarcode: z.boolean().optional(),
  /** The day of the label that an undo brings back. Absent is now, and so is a later one. */
  savedAt: z.iso.datetime().optional(),
});

export const favoriteInputSchema = z.object({
  ...foodRefShape, favorite: z.boolean(),
}).refine(namesOneFood);

export const avoidedInputSchema = z.object({
  ...foodRefShape, avoided: z.boolean(),
}).refine(namesOneFood);

/** The member's own household measure of one food (014/FR-047). */
export const measureInputSchema = z.object({
  ...foodRefShape, label: text(40).min(1), grams,
}).refine(namesOneFood);

const yieldPortions = z.number().positive().max(100).nullable();

/** The id a write gave to what it saved. */
export const savedIdSchema = z.object({ id: z.uuid() });

export const dietSlugs = [
  'cetogenica', 'low-carb', 'mediterranea', 'jejum-intermitente', 'paleo',
  'vegana', 'iifym', 'detox', 'dash', 'atkins',
] as const;

/** What a deleted meal takes with it: its diets, and the planned meals it was the dish of. */
export const mealTiesSchema = z.object({
  diets: z.array(z.enum(dietSlugs)).max(dietSlugs.length),
  // No limit of its own: the meal is gone when this is read, and a member plans any number of days.
  planned: z.array(z.object({ localDay, mealSlot, name: z.string().min(1).max(200) })),
});

/** A saved meal; with a yield in portions it is a recipe (014/FR-045). */
export const savedMealInputSchema = z.object({
  name: text(80).min(1),
  // A page opened before recipes existed sends no yield.
  yieldPortions: yieldPortions.default(null),
  items: z.array(z.object({ ...foodRefShape, grams }).refine(namesOneFood)).min(1).max(30),
  /** A deleted meal comes back with its id and its ties, so a second try adds none (029/FR-005). */
  restored: mealTiesSchema.extend({ id: z.uuid() }).optional(),
});

export const waterRemovedSchema = z.object({ millilitres: z.number().int() });

export const waterInputSchema = z.object({
  localDay, millilitres: z.number().int().min(1).max(5_000),
});

/** The goals the member sets; an absent one stays as it is (014/FR-013, FR-021). */
export const nutritionGoalsInputSchema = z.object({
  waterMl: z.number().int().min(250).max(10_000)
    .nullable()
    .optional(),
  weightKg: z.number().positive().max(700).nullable()
    .optional(),
}).refine((goals) => Object.values(goals).some((value) => value !== undefined));

/** A mark the member writes on the timeline (014/FR-026). */
export const timelineNoteInputSchema = z.object({ localDay, text: text(200).min(1) });

export const settingsPatchSchema = z.object({
  /** Null goes back to the factor of the activity level. */
  factor: z.number().positive().max(2.5).nullable()
    .optional(),
  goal: z.enum(nutritionGoals).optional(),
  adjustmentKcal: z.number().int().min(-2_000).max(2_000)
    .optional(),
  proteinRatePerKg: z.number().positive().max(10).optional(),
  fatShare: z.number().min(0).max(1).optional(),
}).refine((patch) => Object.values(patch).some((value) => value !== undefined));

const answer = text(2_000);

/** The assessment in the member's own words; every answer may stay empty (014/FR-040). */
export const assessmentInputSchema = z.object({
  history: answer, allergies: answer, restrictions: answer, routine: answer, reason: answer,
});

export const assessmentViewSchema = assessmentInputSchema.extend({
  updatedOn: localDay.nullable(),
});

const feeling = z.number().int().min(1).max(5)
  .nullable();

/** How a day went; with every answer empty the day keeps no record (014/FR-060). */
export const checkInSchema = z.object({
  localDay,
  hunger: feeling,
  energy: feeling,
  digestion: feeling,
  sleepHours: z.number().min(0).max(24).multipleOf(0.5)
    .nullable(),
  note: text(500),
});

export const waterIntervals = [60, 90, 120, 180, 240] as const;

/** Meal and water reminders, each with its own switch (014/FR-061). */
export const remindersSchema = z.object({
  meals: z.object({
    enabled: z.boolean(),
    times: z.record(mealSlot, clockTime.nullable()),
  }).refine(({ enabled, times }) => (
    !enabled || Object.values(times).some((time) => time !== null)
  ), { path: ['times'] }),
  water: z.object({
    enabled: z.boolean(),
    start: clockTime,
    end: clockTime,
    everyMinutes: z.literal(waterIntervals),
  }).refine(({ start, end }) => start < end, { path: ['end'] }),
});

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

const glycemicChoiceSchema = z.object({
  // Older callers may omit the key only when rank and value identify one eligible source.
  sourceKey: z.uuid().optional(),
  rank: z.enum(['table', 'study', 'community']),
  value: z.number().positive(),
});

export const confirmFoodFieldSchema = z.object({
  field: text(40).min(1),
  chosen: z.enum(['working', 'snapshot']),
  glycemic: glycemicChoiceSchema.optional(),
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
  glycemicIndex: z.number().nullable().default(null),
});

export const foodListSchema = z.object({ foods: z.array(foodViewSchema) });

export const diaryEntryViewSchema = z.object({
  id,
  foodId: id.nullable(),
  ownFoodId: id.nullable(),
  foodName: z.string().nullable(),
  /** The catalog group; null for an own food or one that left the catalog. */
  category: z.string().nullable(),
  /** Published for the catalog food. Null when no value is published (023/FR-003). */
  glycemicIndex: z.number().nullable().default(null),
  grams: z.number(),
  nutrients: nutrientsSchema,
  mealSlot: mealSlot.nullable(),
  eatenAt: z.string().nullable(),
});

export const diaryListSchema = z.object({
  localDay,
  entries: z.array(diaryEntryViewSchema),
});

const macroAmountsSchema = z.object({
  calories: z.number(), protein: z.number(), carbohydrate: z.number(), fat: z.number(),
});

export const recordedTargetSchema = macroAmountsSchema.extend({ effectiveDay: localDay });

/** A food ready to be chosen, with its values in 100 g. */
export const shelfFoodSchema = z.object({
  foodId: id.nullable(),
  ownFoodId: id.nullable(),
  name: z.string(),
  brand: z.string().nullable(),
  category: z.string().nullable(),
  /** A measured portion; the marked 100 g default of 008/FR-011 is not one. */
  serving: z.object({ unit: z.enum(['scoop', 'unit']), grams: z.number() }).nullable(),
  per100: nutrientsSchema,
  /** Published glycemic index. Null until a published value is stored (023/FR-003). */
  glycemicIndex: z.number().nullable().default(null),
  /** Only an own food has it: its barcode and when its label was saved (021/FR-002). */
  label: z.object({ barcode: z.string().nullable(), savedAt: z.iso.datetime() }).nullable(),
});

export const plannedMealSchema = z.object({
  mealSlot,
  outcome: z.enum(planOutcomes).nullable(),
  /** Null when the meal was planned food by food. */
  dish: z.object({ ...dishRef, name: z.string(), scale: z.number() }).nullable().default(null),
  calories: z.number(),
  items: z.array(z.object({
    id,
    foodName: z.string(),
    grams: z.number(),
    /** Null when the food can no longer be logged. */
    food: shelfFoodSchema.nullable(),
  })),
});

const planAdherenceSchema = z.object({ planned: z.number().int(), eaten: z.number().int() });

/** The week of a day: its planned meals, the targets, adherence, and what to buy. */
export const planViewSchema = z.object({
  today: localDay,
  days: z.array(z.object({
    localDay,
    meals: z.array(plannedMealSchema),
    planned: macroAmountsSchema,
    target: macroAmountsSchema.nullable(),
    /** What was logged today, and the energy still planned; null on the other days. */
    logged: z.object({
      consumed: macroAmountsSchema,
      ahead: z.number(),
      meals: z.array(z.object({
        mealSlot: mealSlot.nullable(),
        calories: z.number(),
        foods: z.array(z.object({
          foodId: id.nullable(),
          ownFoodId: id.nullable(),
          foodName: z.string(),
          category: z.string().nullable(),
          glycemicIndex: z.number().nullable(),
          grams: z.number(),
          /** The values of these grams, as they were logged. */
          nutrients: nutrientsSchema,
        })),
      })),
    }).nullable().default(null),
  })),
  adherence: planAdherenceSchema.extend({ days: z.number().int() }),
  shopping: z.array(z.object({
    key: z.string(),
    foodName: z.string(),
    category: z.string().nullable(),
    grams: z.number(),
    ticked: z.boolean(),
  })),
});

/** The next meal without a record, and up to five dishes that fit it (029/FR-010, FR-013). */
export const nextMealSchema = z.object({
  localDay,
  /** Null when the day is closed. */
  mealSlot: mealSlot.nullable(),
  planned: z.boolean(),
  left: macroAmountsSchema.nullable(),
  dishes: z.array(z.object({
    ...dishRef,
    name: z.string(),
    minutes: z.number().nullable(),
    /** The size that comes closest to what is left. */
    scale: z.number(),
    /** The foods of one portion. */
    foods: z.array(z.object({ food: shelfFoodSchema, grams: z.number() })),
  })),
});

/** The foods at home, as a whole set (029/FR-030). */
export const homeFoodsInputSchema = z.object({
  foods: z.array(z.object(foodRefShape).refine(namesOneFood)).max(1000),
});

export const homeFoodsSchema = z.object({
  foods: z.array(shelfFoodSchema),
  /** The foods of the dishes the member can cook, the most used first. */
  usual: z.array(z.object({ food: shelfFoodSchema, dishes: z.number().int() })),
});

/** Dishes by missing foods, then by time (029/FR-030). */
export const kitchenPageSchema = z.object({
  dishes: z.array(z.object({
    ...dishRef,
    key: z.string(),
    name: z.string(),
    occasion: z.string().nullable(),
    minutes: z.number().nullable(),
    calories: z.number(),
    foods: z.array(z.object({ food: shelfFoodSchema, grams: z.number(), atHome: z.boolean() })),
    missing: z.number().int(),
  })),
  total: z.number().int(),
  ready: z.number().int(),
  next: z.uuid().nullable(),
});

/** Any day of the week to fill. */
export const planFillInputSchema = z.object({ localDay });

export const planFillSchema = z.object({
  fillId: id,
  filled: z.array(z.object({ localDay, mealSlot, name: z.string() })),
  unfilled: z.array(z.object({
    localDay, mealSlot, reason: z.enum(['no-dish', 'low-energy-day']),
  })),
});

export const planUnfillSchema = z.object({ cleared: z.number().int() });

export const planAdjustmentSchema = z.object({
  portions: z.array(z.object({ id, grams: z.number() })),
  planned: macroAmountsSchema,
});

const weightSource = z.enum(['training', 'progress']);

/** One day of the follow-up, with everything the day screen shows (014/FR-005). */
export const nutritionDaySchema = z.object({
  localDay,
  today: localDay,
  entries: z.array(diaryEntryViewSchema),
  consumed: macroAmountsSchema,
  target: recordedTargetSchema.nullable(),
  left: macroAmountsSchema.nullable(),
  missing: z.array(z.string()),
  weight: z.object({ weightKg: z.number(), localDay, source: weightSource }).nullable(),
  nutrients: z.array(z.object({
    key: z.string(),
    unit: z.enum(nutrientUnits),
    total: z.number(),
    known: z.number().int(),
    foods: z.number().int(),
  })),
  water: z.object({
    totalMl: z.number().int(), goalMl: z.number().int().nullable(), lastId: id.nullable(),
  }),
  week: z.array(z.object({
    localDay, calories: z.number().nullable(), targetCalories: z.number().nullable(),
  })),
  previous: z.partialRecord(mealSlot, localDay),
  plan: z.array(plannedMealSchema),
  checkIn: checkInSchema.nullable(),
});

const intakeMeanSchema = z.object({
  days: z.number().int(),
  mean: macroAmountsSchema.nullable(),
  waterDays: z.number().int(),
  waterMl: z.number().nullable(),
});

const weightPointSchema = z.object({ localDay, weightKg: z.number() });

const periodSummarySchema = z.object({
  from: localDay,
  to: localDay,
  totalDays: z.number().int(),
  intake: intakeMeanSchema,
  adherence: z.object({ compared: z.number().int(), inside: z.number().int() }),
  weight: z.object({
    first: weightPointSchema,
    last: weightPointSchema,
    changeKg: z.number(),
    spanDays: z.number().int(),
  }).nullable(),
  waistCm: z.object({ first: z.number(), last: z.number() }).nullable(),
  plan: planAdherenceSchema,
});

const timelineNoteSchema = z.object({ id, localDay, text: z.string() });

export const evolutionMarkSchema = z.discriminatedUnion('kind', [
  timelineNoteSchema.extend({ kind: z.literal('note') }),
  z.object({
    kind: z.literal('target'),
    localDay,
    calories: z.number(),
    previousCalories: z.number().nullable(),
  }),
  z.object({ kind: z.literal('weight-goal'), localDay, weightKg: z.number() }),
]);

export const evolutionPresets = [7, 30, 90, 365] as const;

/** Everything Evolução shows of a range, apart from photos and lab results (014/FR-020). */
export const evolutionSchema = z.object({
  today: localDay,
  summary: periodSummarySchema,
  previous: periodSummarySchema.nullable(),
  days: z.array(z.object({
    localDay,
    intake: macroAmountsSchema.nullable(),
    target: macroAmountsSchema.nullable(),
    waterMl: z.number().nullable(),
  })),
  weeks: z.array(intakeMeanSchema.extend({ from: localDay, to: localDay })),
  weekdays: z.array(intakeMeanSchema),
  meals: z.array(z.object({
    mealSlot: mealSlot.nullable(), days: z.number().int(), calories: z.number(),
  })),
  weights: z.array(weightPointSchema.extend({ mean7: z.number() })),
  weightGoal: z.object({ weightKg: z.number(), setOn: localDay }).nullable(),
  measurements: z.array(z.object({
    localDay,
    values: z.record(z.string(), z.number().nullable()),
    manualBodyFatPercent: z.number().nullable(),
    bodyFat: z.array(z.object({
      formula: z.string(), percent: z.number(), leanMassKg: z.number().nullable(),
    })),
  })),
  nutrients: z.array(z.object({
    key: z.string(),
    unit: z.enum(nutrientUnits),
    mean: z.number().nullable(),
    known: z.number().int(),
    foods: z.number().int(),
    reference: z.object({ amount: z.number(), kind: z.enum(['rda', 'ai']) }).nullable(),
    sources: z.array(z.object({ name: z.string(), total: z.number() })),
  })),
  referenceMissing: z.array(z.string()),
  variety: z.object({
    entries: z.number().int(),
    foods: z.number().int(),
    groups: z.array(z.object({
      category: z.string().nullable(), entries: z.number().int(),
    })),
  }),
  expenditure: z.object({
    kcal: z.number().nullable(),
    loggedDays: z.number().int(),
    missingDays: z.number().int(),
    weightSpanDays: z.number().int(),
    missingWeightDays: z.number().int(),
  }),
  marks: z.array(evolutionMarkSchema),
  /** Only the days that have a record. */
  checkIns: z.array(checkInSchema),
});

export const foodMeasureSchema = z.object({
  /** Null on a published measure, which the member cannot delete. */
  id: id.nullable(),
  foodId: id.nullable(),
  ownFoodId: id.nullable(),
  label: z.string(),
  grams: z.number(),
  /** IBGE measures cite a page; USDA portions cite their row (015/FR-006). */
  source: z.object({
    name: z.string(),
    page: z.number().int().nullable(),
    reference: z.string().nullable(),
  }).nullable(),
});

/** The foods the member picks from when logging (014/FR-011). */
export const foodShelfSchema = z.object({
  recent: z.array(z.object({ food: shelfFoodSchema, grams: z.number() })),
  favorites: z.array(shelfFoodSchema),
  avoided: z.array(shelfFoodSchema),
  savedMeals: z.array(z.object({
    id,
    name: z.string(),
    yieldPortions,
    items: z.array(z.object({
      foodName: z.string(), grams: z.number(), food: shelfFoodSchema.nullable(),
    })),
  })),
  ownFoods: z.array(shelfFoodSchema),
  measures: z.array(foodMeasureSchema),
  /** The daily reference of the member, and what the profile lacks to have one (014/FR-030). */
  reference: z.object({
    amounts: z.record(z.string(), z.number()), missing: z.array(z.string()),
  }).default({ amounts: {}, missing: [] }),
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
  weightSource: weightSource.nullable(),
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
    foodId: id.nullable(),
    ownFoodId: id.nullable(),
    foodName: z.string().nullable(),
    grams: z.number(),
    nutrients: nutrientsSchema,
    mealSlot: mealSlot.nullable(),
    eatenAt: z.string().nullable(),
  })),
  settings: settingsViewSchema.nullable(),
  measurements: z.array(z.object({
    localDay,
    values: z.record(z.string(), z.number().nullable()),
    manualBodyFatPercent: z.number().nullable(),
  })),
  ownFoods: z.array(z.object({
    id,
    name: z.string(),
    brand: z.string().nullable(),
    portionGrams: z.number(),
    per100: nutrientsSchema,
    barcode: z.string().nullable(),
    labelSavedAt: z.iso.datetime(),
  })),
  favorites: z.array(z.object({ foodId: id.nullable(), ownFoodId: id.nullable() })),
  avoided: z.array(z.object({ foodId: id.nullable(), ownFoodId: id.nullable() })),
  homeFoods: z.array(z.object({ foodId: id.nullable(), ownFoodId: id.nullable() })).default([]),
  /** Only the member's own; the published ones are not personal data. */
  measures: z.array(foodMeasureSchema),
  savedMeals: z.array(z.object({
    id,
    name: z.string(),
    yieldPortions,
    items: z.array(z.object({
      foodId: id.nullable(), ownFoodId: id.nullable(), foodName: z.string(), grams: z.number(),
    })),
  })),
  water: z.array(z.object({ id, localDay, millilitres: z.number().int() })),
  waterGoalMl: z.number().int().nullable(),
  weightGoal: z.object({ weightKg: z.number(), setOn: localDay }).nullable(),
  assessment: assessmentViewSchema.nullable(),
  plan: z.object({
    items: z.array(z.object({
      id,
      localDay,
      mealSlot,
      foodId: id.nullable(),
      ownFoodId: id.nullable(),
      foodName: z.string(),
      grams: z.number(),
    })),
    outcomes: z.array(z.object({ localDay, mealSlot, outcome: z.enum(planOutcomes) })),
    dishes: z.array(z.object({
      ...dishRef,
      localDay,
      mealSlot,
      name: z.string(),
      scale: z.number(),
      fillId: id.nullable(),
    })),
    shopping: z.array(z.object({ weekStart: localDay, foodKey: z.string() })),
  }),
  marks: z.array(timelineNoteSchema),
  checkIns: z.array(checkInSchema),
  reminders: remindersSchema.nullable(),
  /** The access given to professionals and what each one read (021, section 9). */
  professionalAccess: z.object({
    grants: z.array(grantSchema), reads: z.array(grantReadSchema),
  }),
  targets: z.array(recordedTargetSchema),
  dietChoice: z.object({
    dietSlug: z.string().nullable(),
    fastingWindow: z.enum(['16/8', '5/2']).nullable(),
    fastingLowDays: z.array(z.number().int().min(1).max(7)).max(2),
    windowStart: z.number().int().min(0).max(16)
      .default(12),
  }),
  recipeDiets: z.array(z.object({
    id: z.uuid(),
    diets: z.array(z.enum([
      'cetogenica', 'low-carb', 'mediterranea', 'jejum-intermitente', 'paleo',
      'vegana', 'iifym', 'detox', 'dash', 'atkins',
    ])),
  })),
});
export const dietOccasions = [
  'breakfast', 'meal', 'snack', 'dessert', 'pre-training', 'post-training',
] as const;
const dietSlug = z.enum(dietSlugs);
const dietOccasion = z.enum(dietOccasions);
export const dietChoiceInputSchema = z.object({
  dietSlug: dietSlug.nullable(),
  fastingWindow: z.enum(['16/8', '5/2']).nullable(),
  fastingLowDays: z.array(z.number().int().min(1).max(7)).max(2).optional(),
  windowStart: z.number().int().min(0).max(16)
    .optional(),
});
export const dietTagsInputSchema = z.object({
  diets: z.array(dietSlug).max(10),
});
/** One food of a portion, as the plate draws it (029/FR-004). No category: it left the catalog. */
export const plateFoodSchema = z.object({
  foodName: z.string(), category: z.string().nullable(), grams: z.number(),
});
/** A food of a recipe, with what the glycemic index of the whole portion needs (029/FR-009). */
export const recipePlateFoodSchema = plateFoodSchema.extend({
  /** Published for the food. Null when no value is published. */
  glycemicIndex: z.number().nullable().default(null),
  /** The grams of carbohydrate with the fiber. Null when it is unknown. */
  carbohydrate: z.number().nullable().default(null),
  /** The grams of carbohydrate without the fiber. Null when either of them is unknown. */
  digestibleCarbohydrate: z.number().nullable().default(null),
});
export const recipeSummarySchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  occasion: dietOccasion,
  yieldPortions: z.number(),
  diets: z.array(dietSlug),
  calories: z.number().nullable(),
  protein: z.number().nullable(),
  carbohydrate: z.number().nullable(),
  fat: z.number().nullable(),
  phase: z.number().int().min(1).max(4)
    .nullable(),
  /** The foods of one portion, in the order of the recipe. */
  plate: z.array(recipePlateFoodSchema),
  /** Fiber, vitamins, and minerals of one portion, and how many of its foods have the value. */
  nutrients: z.record(z.string(), z.object({
    amount: z.number(), known: z.number().int(),
  })).default({}),
});
export const dietListSchema = z.object({
  diets: z.array(z.object({
    slug: dietSlug,
    name: z.string(),
    summary: z.string(),
    /** One recipe of the diet for breakfast, one for a meal, and one for a snack. */
    dishes: z.array(recipeSummarySchema),
  })),
  choice: z.object({
    dietSlug: dietSlug.nullable(),
    fastingWindow: z.enum(['16/8', '5/2']).nullable(),
    fastingLowDays: z.array(z.number().int().min(1).max(7)).max(2),
    windowStart: z.number().int().min(0).max(16)
      .default(12),
  }),
  suggestion: z.object({
    dietSlug,
    reason: z.string(),
  }).nullable(),
  trainingToday: z.boolean(),
  shortcut: z.array(recipeSummarySchema),
});
export const dietPageSchema = z.object({
  slug: dietSlug,
  name: z.string(),
  summary: z.string(),
  body: z.string(),
  /** One statement for each paragraph of the body, to be marked before reading it (029/FR-046). */
  quiz: z.array(z.object({ statement: z.string(), holds: z.boolean() })).default([]),
  recipes: z.array(recipeSummarySchema),
  menus: z.array(z.object({
    dayKind: z.enum(['training', 'rest']),
    occasion: dietOccasion,
    recipe: recipeSummarySchema,
    serveAt: z.string().nullable(),
  })),
  lowEnergyToday: z.boolean(),
  /** Foods to compose a meal of this diet, some of which it leaves out (029/FR-047). */
  tray: z.object({
    maxCarbohydrate: z.number().nullable(),
    foods: z.array(z.object({
      food: shelfFoodSchema,
      grams: z.number(),
      leftOut: z.boolean(),
      leaveOutReason: z.enum(['category', 'food', 'unclassified']).nullable().default(null),
    })),
  }).nullable().default(null),
});
export const dietDayQuerySchema = z.object({
  day: localDay.optional(),
  kind: z.enum(['training', 'rest']).optional(),
});
export const dietDaySchema = z.object({
  factor: z.number(),
  kind: z.enum(['training', 'rest']),
  localDay,
  dishes: z.array(z.object({
    occasion: dietOccasion,
    name: z.string(),
    phase: z.number().int().nullable(),
    foods: z.array(z.object({
      foodName: z.string(), category: z.string().nullable(), grams: z.number(),
    })),
    calories: z.number().nullable(),
    protein: z.number().nullable(),
    carbohydrate: z.number().nullable(),
    fat: z.number().nullable(),
  })),
  totals: z.object({
    calories: z.number().nullable(),
    protein: z.number().nullable(),
    carbohydrate: z.number().nullable(),
    fat: z.number().nullable(),
  }),
  target: z.object({
    calories: z.number(), protein: z.number(), carbohydrate: z.number(), fat: z.number(),
  }).nullable(),
  energy: z.enum(['fits', 'short', 'over', 'unknown', 'no-target']),
  energyGap: z.number().nullable(),
  proteinShort: z.number().nullable(),
  limit: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('none') }),
    z.object({
      kind: z.enum(['fits', 'over']),
      nutrient: z.enum(['sodium', 'carbohydrate']),
      amount: z.number(),
      ceiling: z.number(),
    }),
    z.object({
      kind: z.literal('unknown'),
      nutrient: z.enum(['fiber', 'sodium', 'carbohydrate']),
    }),
  ]),
  leftOut: z.array(z.object({
    name: z.string(),
    reason: z.enum(['category', 'food', 'unclassified']),
  })),
  diaryEmpty: z.boolean(),
  lowEnergyToday: z.boolean(),
  menusInReview: z.boolean(),
});
/** The most recipes one page brings (029/FR-031). */
export const recipePageSize = 24;
export const dietRecipePageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(recipePageSize),
  after: z.uuid().nullable(),
});
export const dietRecipeListSchema = z.object({
  recipes: z.array(recipeSummarySchema),
  total: z.number().int(),
  /** The recipe to ask the next page after; null on the last one. */
  next: z.uuid().nullable(),
});
export const dietRecipeSchema = recipeSummarySchema.extend({
  /** `minutes` is null when the step has no wait (029/FR-032). */
  steps: z.array(z.object({
    text: z.string(), minutes: z.number().positive().nullable(),
  })),
  items: z.array(z.object({
    foodId: z.uuid(), foodName: z.string(), grams: z.number(), retired: z.boolean(),
  })),
});
export const dietCopySchema = z.object({ id: z.uuid() });
export const dietTagsSchema = z.object({
  meals: z.array(z.object({ id: z.uuid(), diets: z.array(dietSlug) })),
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
  /** The published table behind the working value (015/FR-006); null otherwise. */
  published: z.object({
    source: z.string(),
    reference: z.string(),
    closest: z.boolean(),
    note: z.string().nullable(),
  }).nullable(),
});

export const provenanceSchema = z.object({
  glycemicOptions: z.array(glycemicChoiceSchema.extend({
    sourceKey: z.uuid(),
    importedAt: z.iso.datetime({ offset: true }).nullable(),
    selectable: z.boolean(),
    source: z.string().nullable(),
    confirmed: z.boolean(),
  })).optional(),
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
  /** Binomial or published chemical name. Null until a source states one. */
  scientificName: z.string().nullable().default(null),
  /** Published glycemic index. Null until a reusable published value is stored. */
  glycemicIndex: z.number().nullable().default(null),
  glycemicCommunity: z.boolean().optional(),
  duplicateName: z.boolean().optional(),
  /** Ingredient scientific names a source stated. Empty when none were stored. */
  ingredientScientificNames: z.array(z.string()).default([]),
  /** Diets the food was reviewed as fitting. Null without a review (023/FR-004). */
  diets: z.array(z.string()).nullable().default(null),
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
  /** Binomial or published chemical name. Null until a source states one. */
  scientificName: z.string().nullable().default(null),
  /** Published glycemic index. Null until a reusable published value is stored. */
  glycemicIndex: z.number().nullable().default(null),
  glycemicCommunity: z.boolean().optional(),
  duplicateName: z.boolean().optional(),
  /** Other names a search finds the food by. */
  aliases: z.array(z.string()).default([]),
  /** Diets the food was reviewed as fitting. Null without a review (023/FR-004). */
  diets: z.array(z.string()).nullable().default(null),
});

export const publicFoodListSchema = z.object({
  foods: z.array(publicFoodSummarySchema),
});

export const publicDietListSchema = z.object({
  diets: z.array(z.object({ slug: z.string(), name: z.string(), summary: z.string() })),
});

export const nutritionSitemapSchema = z.object({ entries: z.array(z.string()) });

// The meal photo (021, delivery 2).

export const mealPhotoNoticeSchema = z.object({ accepted: z.boolean() });

/** A JPEG the browser drew again; it fits the usual 1 MiB body. */
export const mealPhotoSchema = z.object({ dataBase64: z.string().min(1).max(1_000_000) });

export const mealPhotoAccessSchema = z.object({
  available: z.boolean(), accepted: z.boolean(), left: z.number().int(),
});

export const mealProposalSchema = z.object({
  foods: z.array(z.object({
    name: z.string(),
    /** Null is a search to finish. */
    food: shelfFoodSchema.nullable(),
    grams: z.number().nullable(),
    confident: z.boolean(),
  })),
});

export type MealPhotoAccessView = z.infer<typeof mealPhotoAccessSchema>;
export type MealProposalView = z.infer<typeof mealProposalSchema>;

export const nutritionPaths = {
  memberFoods: '/v1/app/nutrition/foods',
  memberDay: '/v1/app/nutrition/day',
  memberNextMeal: '/v1/app/nutrition/day/next',
  memberPlan: '/v1/app/nutrition/plan',
  memberPlanFills: '/v1/app/nutrition/plan/fill',
  memberPlanFill: '/v1/app/nutrition/plan/fill/:id',
  memberPlanMeals: '/v1/app/nutrition/plan/meals',
  memberPlanCopies: '/v1/app/nutrition/plan/copies',
  memberPlanAdjustments: '/v1/app/nutrition/plan/adjustments',
  memberPlanPortions: '/v1/app/nutrition/plan/portions',
  memberPlanOutcomes: '/v1/app/nutrition/plan/outcomes',
  memberPlanOutcome: '/v1/app/nutrition/plan/outcomes/:day/:slot',
  memberShopping: '/v1/app/nutrition/plan/shopping',
  memberEvolution: '/v1/app/nutrition/evolution',
  memberMarks: '/v1/app/nutrition/marks',
  memberMark: '/v1/app/nutrition/marks/:id',
  memberShelf: '/v1/app/nutrition/shelf',
  memberMealPhoto: '/v1/app/nutrition/meal-photo',
  memberMealPhotoProposals: '/v1/app/nutrition/meal-photo/proposals',
  memberOwnFoods: '/v1/app/nutrition/own-foods',
  memberOwnFood: '/v1/app/nutrition/own-foods/:id',
  memberFavorites: '/v1/app/nutrition/favorites',
  memberAvoided: '/v1/app/nutrition/avoided',
  memberHomeFoods: '/v1/app/nutrition/home-foods',
  memberKitchen: '/v1/app/nutrition/kitchen',
  memberMeasures: '/v1/app/nutrition/measures',
  memberMeasure: '/v1/app/nutrition/measures/:id',
  memberSavedMeals: '/v1/app/nutrition/saved-meals',
  memberSavedMeal: '/v1/app/nutrition/saved-meals/:id',
  memberWater: '/v1/app/nutrition/water',
  memberWaterEntry: '/v1/app/nutrition/water/:id',
  memberGoals: '/v1/app/nutrition/goals',
  memberDiary: '/v1/app/nutrition/diary',
  memberMeals: '/v1/app/nutrition/diary/meals',
  memberDiaryCopies: '/v1/app/nutrition/diary/copies',
  memberDiaryEntry: '/v1/app/nutrition/diary/:id',
  memberSharedDiary: '/v1/app/nutrition/shared/:id/diary',
  memberTarget: '/v1/app/nutrition/target',
  memberTargetPreview: '/v1/app/nutrition/target/preview',
  memberAssessment: '/v1/app/nutrition/assessment',
  memberDiets: '/v1/app/nutrition/diets',
  memberDiet: '/v1/app/nutrition/diets/:slug',
  memberDietDay: '/v1/app/nutrition/diets/:slug/day',
  memberDietChoice: '/v1/app/nutrition/diets/choice',
  memberDietSuggestion: '/v1/app/nutrition/diets/suggestion',
  memberDietRecipes: '/v1/app/nutrition/diet-recipes',
  memberDietRecipe: '/v1/app/nutrition/diet-recipes/:id',
  memberDietRecipeCopy: '/v1/app/nutrition/diet-recipes/:id/copy',
  memberSavedMealDiets: '/v1/app/nutrition/saved-meals/:id/diets',
  memberDietTags: '/v1/app/nutrition/diet-tags',
  memberCheckIns: '/v1/app/nutrition/check-ins',
  memberReminders: '/v1/app/nutrition/reminders',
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
  publicDiets: '/v1/public/dietas',
  publicNutritionSitemap: '/v1/public/nutrition/sitemap',
} as const;

/** Fills `:name` segments of a nutrition path; parameter names may be camelCase. */
export const nutritionPath = (path: string, params: Record<string, string>): string => path.replace(
  /:([a-zA-Z]+)/gu,
  (_, name: string) => encodeURIComponent(params[name] ?? ''),
);

export type FoodMacros = z.infer<typeof foodMacrosSchema>;
export type PublicDiet = z.infer<typeof publicDietListSchema>['diets'][number];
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
export type DietListView = z.infer<typeof dietListSchema>;
export type DietPageView = z.infer<typeof dietPageSchema>;
export type DietDayView = z.infer<typeof dietDaySchema>;
export type PlateFood = z.infer<typeof plateFoodSchema>;
export type DietRecipeView = z.infer<typeof dietRecipeSchema>;
export type DietRecipeListView = z.infer<typeof dietRecipeListSchema>;
export type RecipeSummaryView = z.infer<typeof recipeSummarySchema>;
export type DietChoiceInput = z.infer<typeof dietChoiceInputSchema>;
export type DietTagsInput = z.infer<typeof dietTagsInputSchema>;
export type DiaryLogInput = z.infer<typeof diaryLogSchema>;
export type SettingsPatchInput = z.infer<typeof settingsPatchSchema>;
export type AssessmentInput = z.infer<typeof assessmentInputSchema>;
export type AssessmentView = z.infer<typeof assessmentViewSchema>;
export type DayCheckIn = z.infer<typeof checkInSchema>;
export type RemindersView = z.infer<typeof remindersSchema>;
export type ProfileInput = z.infer<typeof profileInputSchema>;
export type MeasurementSaveInput = z.infer<typeof measurementSaveSchema>;
export type FoodDraftInput = z.infer<typeof foodDraftSchema>;
export type FoodPatchInput = z.infer<typeof foodPatchSchema>;
export type ConfirmFoodFieldInput = z.infer<typeof confirmFoodFieldSchema>;
export type EstimateInput = z.infer<typeof estimateInputSchema>;
export type MealSlot = (typeof mealSlots)[number];
export type DiaryEditInput = z.infer<typeof diaryEditSchema>;
export type MealLogInput = z.infer<typeof mealLogSchema>;
export type DiaryCopyInput = z.infer<typeof diaryCopySchema>;
export type DiaryCopyResult = z.infer<typeof diaryCopyResultSchema>;
export type OwnFoodInput = z.infer<typeof ownFoodInputSchema>;
export type FavoriteInput = z.infer<typeof favoriteInputSchema>;
export type AvoidedInput = z.infer<typeof avoidedInputSchema>;
export type MeasureInput = z.infer<typeof measureInputSchema>;
export type FoodMeasure = z.infer<typeof foodMeasureSchema>;
export type MealTies = z.infer<typeof mealTiesSchema>;
export type SavedMealInput = z.infer<typeof savedMealInputSchema>;
export type WaterInput = z.infer<typeof waterInputSchema>;
export type NutritionDayView = z.infer<typeof nutritionDaySchema>;
export type PlanView = z.infer<typeof planViewSchema>;
export type PlannedMeal = z.infer<typeof plannedMealSchema>;
export type NextMealView = z.infer<typeof nextMealSchema>;
export type OfferedDish = NextMealView['dishes'][number];
export type HomeFoodsInput = z.infer<typeof homeFoodsInputSchema>;
export type HomeFoodsView = z.infer<typeof homeFoodsSchema>;
export type KitchenPageView = z.infer<typeof kitchenPageSchema>;
export type KitchenDish = KitchenPageView['dishes'][number];
export type PlanFillView = z.infer<typeof planFillSchema>;
export type PlanAdjustment = z.infer<typeof planAdjustmentSchema>;
export type PlanMealInput = z.infer<typeof planMealInputSchema>;
export type PlanCopyInput = z.infer<typeof planCopySchema>;
export type PlanCopyResult = z.infer<typeof planCopyResultSchema>;
export type PlanRestoreInput = z.infer<typeof planRestoreSchema>;
export type PlanAdjustmentInput = z.infer<typeof planAdjustmentInputSchema>;
export type PlanMealResult = z.infer<typeof planMealResultSchema>;
export type PlanPortionsInput = z.infer<typeof planPortionsInputSchema>;
export type PlanOutcomeInput = z.infer<typeof planOutcomeInputSchema>;
export type ShoppingTickInput = z.infer<typeof shoppingTickInputSchema>;
export type EvolutionView = z.infer<typeof evolutionSchema>;
export type EvolutionMark = z.infer<typeof evolutionMarkSchema>;
export type TimelineNoteInput = z.infer<typeof timelineNoteInputSchema>;
export type FoodShelfView = z.infer<typeof foodShelfSchema>;
export type ShelfFood = z.infer<typeof shelfFoodSchema>;
