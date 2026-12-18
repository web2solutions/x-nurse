import { z } from 'zod';
import { routineSchema } from './training';

/** Personal trainer contracts (spec 016): catalog, plan wizard, plan edits, and readings. */

export const trainerGoals = [
  'hypertrophy', 'strength', 'fat-loss', 'health', 'endurance', 'athletic', 'mobility',
] as const;
export const trainerEquipment = ['gym', 'dumbbells', 'home', 'bands'] as const;
export const trainerLevels = ['beginner', 'intermediate', 'advanced'] as const;
export const trainerSessionLengths = [30, 45, 60, 75] as const;
export const trainerMuscles = [
  'chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs',
] as const;
export const trainerPatterns = [
  'horizontal-push', 'vertical-push', 'horizontal-pull', 'vertical-pull', 'squat', 'hinge',
  'lunge', 'isolation', 'core', 'carry', 'conditioning', 'mobility',
] as const;
export const trainerPeriods = [4, 12, 26, 52] as const;
export const planOrigins = ['wizard', 'team', 'own'] as const;
export const dayStatuses = ['done', 'planned', 'missed', 'rest'] as const;

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/u).max(80);
const localDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);

export const planAnswersSchema = z.object({
  goal: z.enum(trainerGoals),
  daysPerWeek: z.number().int().min(2).max(6),
  sessionMinutes: z.union([z.literal(30), z.literal(45), z.literal(60), z.literal(75)]),
  equipment: z.enum(trainerEquipment),
  level: z.enum(trainerLevels),
});
export type PlanAnswersInput = z.infer<typeof planAnswersSchema>;

export const planSaveSchema = z.object({
  answers: planAnswersSchema,
  swaps: z.array(z.object({
    day: z.number().int().min(0).max(5),
    position: z.number().int().min(0).max(9),
    slug,
  })).max(60),
});
export type PlanSaveInput = z.infer<typeof planSaveSchema>;

export const planLineChangeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('numbers'),
    setCount: z.number().int(),
    repLow: z.number().int(),
    repHigh: z.number().int(),
    restSeconds: z.number().int(),
  }),
  z.object({ kind: z.literal('swap'), slug }),
  z.object({ kind: z.literal('move'), direction: z.enum(['up', 'down']) }),
]);
export type PlanLineChange = z.infer<typeof planLineChangeSchema>;

export const alternativesQuerySchema = z.object({
  slug,
  equipment: z.enum(trainerEquipment),
});

export const periodQuerySchema = z.object({
  weeks: z.coerce.number().pipe(z.union([
    z.literal(4), z.literal(12), z.literal(26), z.literal(52),
  ])),
});

export const catalogEntrySchema = z.object({
  slug,
  name: z.string(),
  nameEn: z.string(),
  family: z.string(),
  pattern: z.enum(trainerPatterns),
  primaryMuscle: z.enum(trainerMuscles),
  secondaryMuscles: z.array(z.string()),
  equipment: z.string(),
  level: z.enum(trainerLevels),
  movement: z.string(),
  load: z.enum(['hands', 'back', 'front', 'hips', 'none']),
  steps: z.array(z.string()),
  tips: z.array(z.string()),
  mistakes: z.array(z.string()),
  alternatives: z.array(slug),
});
export type CatalogEntryView = z.infer<typeof catalogEntrySchema>;
export const catalogSchema = z.object({ exercises: z.array(catalogEntrySchema) });

const planLineSchema = z.object({
  slug,
  setCount: z.number(),
  repLow: z.number(),
  repHigh: z.number(),
  restSeconds: z.number(),
});
export const planPreviewSchema = z.object({
  days: z.array(z.object({
    label: z.string(),
    focus: z.string(),
    lines: z.array(planLineSchema),
  })),
});
export type PlanPreview = z.infer<typeof planPreviewSchema>;

export const alternativesSchema = z.object({ slugs: z.array(slug) });

const weekday = z.number().int().min(1).max(7);
const planRoutineSchema = routineSchema.extend({
  answers: planAnswersSchema.nullable(),
  origin: z.enum(planOrigins),
  weekdays: z.array(weekday),
  archivedAt: z.string().nullable(),
});
export const activePlanSchema = z.object({ plan: planRoutineSchema.nullable() });
export const savedPlanSchema = z.object({ plan: planRoutineSchema });
export type ActivePlan = NonNullable<z.infer<typeof activePlanSchema>['plan']>;

const recordMomentSchema = z.discriminatedUnion('measure', [
  z.object({
    localDay, exerciseName: z.string(), measure: z.literal('load'), estimateKg: z.number(),
  }),
  z.object({
    localDay, exerciseName: z.string(), measure: z.literal('reps'), reps: z.number(),
  }),
]);
export type RecordMomentView = z.infer<typeof recordMomentSchema>;

const routineDaySchema = routineSchema.shape.days.element;

export const trainerTodaySchema = z.object({
  plan: z.object({
    id,
    title: z.string(),
    origin: z.enum(planOrigins),
    answers: planAnswersSchema.nullable(),
    weekdays: z.array(weekday),
  }).nullable(),
  next: routineDaySchema.nullable(),
  nextOn: localDay.nullable(),
  trainsToday: z.boolean(),
  trainedToday: z.boolean(),
  week: z.array(z.object({
    localDay, weekday, today: z.boolean(), status: z.enum(dayStatuses),
  })),
  doneThisWeek: z.number(),
  plannedThisWeek: z.number(),
  streakWeeks: z.number(),
  records: z.array(recordMomentSchema),
});
export type TodayViewBody = z.infer<typeof trainerTodaySchema>;

const weekRowSchema = z.object({
  weekStart: localDay,
  sessions: z.number(),
  tonnageKg: z.number().nullable(),
  workSets: z.number().nullable(),
  meanRpe: z.number().nullable(),
  setsByMuscle: z.record(z.string(), z.number()).nullable(),
});
export type WeekRowView = z.infer<typeof weekRowSchema>;

const trendSchema = z.object({
  exerciseName: z.string(),
  points: z.array(z.object({ localDay, estimateKg: z.number(), bestLoadKg: z.number() })),
  bestEstimateKg: z.number(),
});
export type TrendView = z.infer<typeof trendSchema>;

export const trainerEvolutionSchema = z.object({
  period: z.object({ from: localDay, to: localDay, weeks: z.number() }),
  weeks: z.array(weekRowSchema),
  trends: z.array(trendSchema),
  records: z.array(recordMomentSchema),
  bodyWeight: z.array(z.object({ localDay, weightKg: z.number() })),
  plannedPerWeek: z.number().nullable(),
  goal: z.enum(trainerGoals).nullable(),
  weeklySetRange: z.object({ low: z.number(), high: z.number() }).nullable(),
  means: z.object({
    sessions: z.number().nullable(),
    tonnageKg: z.number().nullable(),
    meanRpe: z.number().nullable(),
  }),
});
export type EvolutionBody = z.infer<typeof trainerEvolutionSchema>;

export const factSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('plateau'), exerciseName: z.string(), sessions: z.number(), bestKg: z.number(),
  }),
  z.object({
    kind: z.literal('regression'),
    exerciseName: z.string(),
    latestKg: z.number(),
    bestKg: z.number(),
    dropPercent: z.number(),
  }),
  z.object({
    kind: z.literal('balance'),
    push: z.number(),
    pull: z.number(),
    upper: z.number(),
    lower: z.number(),
    pushPerPull: z.number().nullable(),
    upperPerLower: z.number().nullable(),
    uneven: z.boolean(),
  }),
  z.object({
    kind: z.literal('below-range'), muscle: z.string(), meanSets: z.number(), low: z.number(),
  }),
  z.object({
    kind: z.literal('consistency'), done: z.number(), planned: z.number(), percent: z.number(),
  }),
]);
export type FactView = z.infer<typeof factSchema>;
export const performanceSchema = z.object({ facts: z.array(factSchema) });

/** Meus planos (016/FR-020, FR-021). */
export const planSummarySchema = z.object({
  id,
  title: z.string(),
  origin: z.enum(planOrigins),
  answers: planAnswersSchema.nullable(),
  weekdays: z.array(weekday),
  dayLabels: z.array(z.string()),
  exerciseCount: z.number(),
  createdAt: z.string(),
  active: z.boolean(),
  archivedAt: z.string().nullable(),
  firstDay: localDay.nullable(),
  lastDay: localDay.nullable(),
  sessionsDone: z.number(),
  sessionsPlanned: z.number(),
});
export type PlanSummaryView = z.infer<typeof planSummarySchema>;
export const planListSchema = z.object({ plans: z.array(planSummarySchema) });
export const planStatsSchema = z.object({
  plan: planSummarySchema,
  adherence: z.array(z.object({ weekStart: localDay, done: z.number(), planned: z.number() })),
  weeks: z.array(weekRowSchema),
  trends: z.array(trendSchema),
  records: z.array(recordMomentSchema),
  tonnageKg: z.number(),
  workSets: z.number(),
  setsByMuscle: z.record(z.string(), z.number()),
});
export type PlanStatsView = z.infer<typeof planStatsSchema>;
export const weekdaysInputSchema = z.object({
  weekdays: z.array(weekday).min(1).max(7).nullable(),
});

export const trainerPaths = {
  catalog: '/v1/app/training/catalog',
  planPreview: '/v1/app/training/plan/preview',
  planAlternatives: '/v1/app/training/plan/alternatives',
  plan: '/v1/app/training/plan',
  planLine: '/v1/app/training/plan/lines/:id',
  today: '/v1/app/training/today',
  evolution: '/v1/app/training/evolution',
  performance: '/v1/app/training/performance',
  plans: '/v1/app/training/plans',
  planStats: '/v1/app/training/plans/:id/stats',
  planActivate: '/v1/app/training/plans/:id/activate',
  planArchive: '/v1/app/training/plans/:id/archive',
  planWeekdays: '/v1/app/training/plans/:id/weekdays',
} as const;
