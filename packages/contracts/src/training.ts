import { z } from 'zod';

/** Training contracts (007): member routes, operator routes, public pages, and the draft job. */

const text = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(64);
const localDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const trainingSetKinds = ['work', 'warm-up', 'drop', 'failure'] as const;
export const followStatuses = ['pending', 'accepted', 'rejected', 'revoked', 'withdrawn'] as const;

export const lineInputSchema = z.object({
  exerciseName: text(120).min(1),
  setCount: z.number().int().min(1).max(40),
  repLow: z.number().int().min(1).max(100),
  repHigh: z.number().int().min(1).max(100),
  restSeconds: z.number().int().min(0).max(3600)
    .nullable(),
});

export const dayInputSchema = z.object({
  label: text(60).min(1),
  lines: z.array(lineInputSchema).min(1).max(40),
});

export const routineInputSchema = z.object({
  title: text(120).min(1),
  days: z.array(dayInputSchema).min(1).max(14),
});

export const programPatchSchema = z.object({
  title: text(120).min(1).optional(),
  days: z.array(dayInputSchema).min(1).max(14).optional(),
}).refine((patch) => patch.title !== undefined || patch.days !== undefined);

export const plateBreakdownSchema = z.object({
  barKg: z.number(),
  platesKg: z.array(z.number()),
  remainderKg: z.number(),
});

export const setInputSchema = z.object({
  exerciseName: text(120).min(1),
  loadKg: z.number().min(0).max(1000),
  reps: z.number().int().min(1).max(100),
  kind: z.enum(trainingSetKinds),
  rpe: z.number().min(1).max(10).nullish(),
  supersetGroup: text(40).nullish(),
  restSeconds: z.number().int().min(0).max(3600)
    .nullish(),
  plates: plateBreakdownSchema.nullish(),
});

export const openDraftSchema = z.object({ routineDayId: id.optional() });
export const weightLogSchema = z.object({ weightKg: z.number().positive().max(700) });
export const preferencesInputSchema = z.object({
  barKg: z.number().min(0).max(1000).optional(),
  loadStepKg: z.number().positive().max(100).optional(),
});
export const followRequestSchema = z.object({ code: text(60).min(1) });
export const followAnswerSchema = z.object({ verdict: z.enum(['accepted', 'rejected']) });
export const commentInputSchema = z.object({ body: text(280).min(1) });
export const reactionInputSchema = z.object({ kind: text(40).min(1) });
export const shareInputSchema = z.object({ shareWithOwner: z.boolean() });
export const suggestionActionSchema = z.object({ exerciseName: text(120).min(1) });
export const confirmFieldsSchema = z.object({ fields: z.array(text(40).min(1)).min(1).max(10) });
export const exercisePatchSchema = z.object({
  name: text(120).min(1).optional(),
  primaryMuscle: text(60).nullish(),
  equipment: text(120).nullish(),
});
export const launchInputSchema = z.object({
  password: z.string().min(1).max(200),
  launched: z.boolean(),
});
export const publishPostSchema = z.object({ sessionId: id });

const storedLineSchema = lineInputSchema.extend({ id });
const routineLineSchema = storedLineSchema.extend({ targetLoadKg: z.number().nullable() });

export const routineSchema = z.object({
  id,
  memberId: id,
  title: z.string(),
  createdAt: z.string(),
  days: z.array(z.object({ id, label: z.string(), lines: z.array(routineLineSchema) })),
});
export const routineListSchema = z.object({ routines: z.array(routineSchema) });

export const catalogProgramSchema = z.object({
  id,
  title: z.string(),
  days: z.array(z.object({ label: z.string(), lines: z.array(lineInputSchema) })),
});
export const catalogListSchema = z.object({ programs: z.array(catalogProgramSchema) });

export const setRecordSchema = z.object({
  id,
  sessionId: id,
  position: z.number(),
  exerciseName: z.string(),
  primaryMuscle: z.string().nullable(),
  loadKg: z.number(),
  reps: z.number(),
  kind: z.enum(trainingSetKinds),
  rpe: z.number().nullable(),
  supersetGroup: z.string().nullable(),
  restSeconds: z.number().nullable(),
  plates: plateBreakdownSchema.nullable(),
});

export const sessionSchema = z.object({
  id,
  memberId: id,
  status: z.enum(['draft', 'completed']),
  localDay,
  routineId: id.nullable(),
  routineDayId: id.nullable(),
  routineTitle: z.string().nullable(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
  sets: z.array(setRecordSchema),
});
export const historySchema = z.object({ sessions: z.array(sessionSchema) });

export const volumeSchema = z.object({
  volume: z.array(z.object({ muscle: z.string(), workSets: z.number() })),
  unclassifiedWorkSets: z.number(),
});
export type VolumeView = z.infer<typeof volumeSchema>;

export const recordViewSchema = z.object({
  exerciseName: z.string(),
  bestLoadKg: z.number(),
  bestRepsAtBestLoad: z.number(),
  bestEstimateKg: z.number().nullable(),
  label: z.literal('estimated'),
});
export const recordsSchema = z.object({ records: z.array(recordViewSchema) });

export const previousSetSchema = z.object({
  previous: z.object({
    loadKg: z.number(),
    reps: z.number(),
    kind: z.enum(trainingSetKinds),
    label: z.literal('history'),
  }).nullable(),
});

export const suggestionSchema = z.object({
  exerciseName: z.string(),
  lineId: z.string().nullable(),
  suggestedLoadKg: z.number(),
  label: z.literal('suggestion'),
});
export const suggestionsSchema = z.object({ suggestions: z.array(suggestionSchema) });
export const suggestionAcceptSchema = z.object({ lineId: z.string(), targetLoadKg: z.number() });

export const preferencesSchema = z.object({
  memberId: id,
  barKg: z.number(),
  loadStepKg: z.number(),
  shareWithOwner: z.boolean(),
  followCode: z.string().nullable(),
});

export const platesSchema = z.object({ plates: plateBreakdownSchema.nullable() });
export const weightResultSchema = z.object({ localDay, weightKg: z.number() });
export const followCodeSchema = z.object({ code: z.string() });

export const followSchema = z.object({
  id,
  authorId: id,
  followerId: id,
  status: z.enum(followStatuses),
  blockedAt: z.string().nullable(),
  createdAt: z.string(),
});
export const followListSchema = z.object({ follows: z.array(followSchema) });

export const postLineSchema = z.object({
  exerciseName: z.string(),
  setCount: z.number(),
  reps: z.array(z.number()),
});
export const postSchema = z.object({
  id,
  authorId: id,
  sessionId: id,
  localDay,
  routineTitle: z.string().nullable(),
  lines: z.array(postLineSchema),
  publishedAt: z.string(),
  withdrawnAt: z.string().nullable(),
});
export const postListSchema = z.object({ posts: z.array(postSchema) });

export const commentViewSchema = z.object({
  id,
  postId: id,
  authorId: id,
  body: z.string(),
  html: z.string(),
  createdAt: z.string(),
});
export const postViewSchema = z.object({
  post: postSchema,
  comments: z.array(commentViewSchema),
  reacted: z.boolean(),
  reactionCount: z.number().int().nonnegative(),
});

export const shareSchema = z.object({ shareWithOwner: z.boolean() });

export const labeledValueSchema = z.object({
  field: z.string(),
  label: z.enum(['working', 'snapshot', 'default', 'estimate', 'conflict', 'gap']),
  value: z.string().nullable(),
});
export const programPageSchema = z.object({
  robots: z.enum(['noindex', 'index']),
  values: z.array(labeledValueSchema),
  structure: z.array(z.object({ label: z.string(), lines: z.array(lineInputSchema) })),
});
export const exercisePageSchema = z.object({
  robots: z.enum(['noindex', 'index']),
  values: z.array(labeledValueSchema),
});
/** FR-015 list contracts are strict so an accidental private field cannot pass unnoticed. */
export const publicProgramCatalogSchema = z.object({
  robots: z.enum(['noindex', 'index']),
  programs: z.array(z.object({
    id,
    title: text(120).min(1),
    /** The training days and the sets of all of them; null while they cannot be shown. */
    volume: z.object({ days: z.number().int(), sets: z.number().int() }).nullable().default(null),
  }).strict()),
}).strict();
export const publicExerciseCatalogSchema = z.object({
  robots: z.enum(['noindex', 'index']),
  exercises: z.array(z.object({
    name: text(120).min(1),
    normalizedName: text(120).min(1),
    primaryMuscle: z.string().nullable().default(null),
    equipment: z.string().nullable().default(null),
  }).strict()),
}).strict();
export const sitemapSchema = z.object({ entries: z.array(z.string()) });

export const launchSchema = z.object({ launched: z.boolean() });

export const adminProgramSchema = z.object({
  id,
  title: z.string(),
  sourceKey: z.string(),
  externalId: z.string(),
  retiredAt: z.string().nullable(),
  operatorEditedAt: z.string().nullable(),
  confirmedFields: z.array(z.string()),
  days: z.array(z.object({ id, label: z.string(), lines: z.array(storedLineSchema) })),
});
export const adminProgramListSchema = z.object({ programs: z.array(adminProgramSchema) });

export const adminExerciseSchema = z.object({
  id,
  name: z.string(),
  normalizedName: z.string(),
  primaryMuscle: z.string().nullable(),
  muscleConfirmed: z.boolean(),
  conflictingMuscle: z.string().nullable(),
  equipment: z.string().nullable(),
  retiredAt: z.string().nullable(),
});
export const adminExerciseListSchema = z.object({ exercises: z.array(adminExerciseSchema) });

export const sweptSchema = z.object({ swept: z.number() });

export const trainingExportSchema = z.object({
  routines: z.array(routineSchema),
  sessions: z.array(sessionSchema),
  preferences: preferencesSchema.nullable(),
  follows: z.array(followSchema),
  posts: z.array(postSchema),
});

export type LineInput = z.infer<typeof lineInputSchema>;
export type DayInput = z.infer<typeof dayInputSchema>;
export type RoutineInput = z.infer<typeof routineInputSchema>;
export type ProgramPatch = z.infer<typeof programPatchSchema>;
export type SetInput = z.input<typeof setInputSchema>;
export type OpenDraftInput = z.infer<typeof openDraftSchema>;
export type PreferencesInput = z.infer<typeof preferencesInputSchema>;
export type ExercisePatch = z.input<typeof exercisePatchSchema>;
export type LaunchInput = z.infer<typeof launchInputSchema>;
export type Routine = z.infer<typeof routineSchema>;
export type CatalogProgram = z.infer<typeof catalogProgramSchema>;
export type TrainingSession = z.infer<typeof sessionSchema>;
export type TrainingSetRecord = z.infer<typeof setRecordSchema>;
export type Suggestion = z.infer<typeof suggestionSchema>;
export type TrainingPreferencesView = z.infer<typeof preferencesSchema>;
export type Follow = z.infer<typeof followSchema>;
export type TrainingPost = z.infer<typeof postSchema>;
export type TrainingPostView = z.infer<typeof postViewSchema>;
export type TrainingComment = z.infer<typeof commentViewSchema>;
export type ProgramPage = z.infer<typeof programPageSchema>;
export type ExercisePage = z.infer<typeof exercisePageSchema>;
export type PublicProgramCatalog = z.infer<typeof publicProgramCatalogSchema>;
export type PublicExerciseCatalog = z.infer<typeof publicExerciseCatalogSchema>;
export type AdminProgram = z.infer<typeof adminProgramSchema>;
export type AdminExercise = z.infer<typeof adminExerciseSchema>;
export type PlateBreakdownView = z.infer<typeof plateBreakdownSchema>;
export type RecordViewRow = z.infer<typeof recordViewSchema>;
export type TrainingExportView = z.infer<typeof trainingExportSchema>;

/** Routes of plan section 5: member, operator, public, and the draft-sweep job. */
export const trainingPaths = {
  memberPrograms: '/v1/app/training/programs',
  memberStartProgram: '/v1/app/training/programs/:id/start',
  memberRoutines: '/v1/app/training/routines',
  memberRoutine: '/v1/app/training/routines/:id',
  memberSessions: '/v1/app/training/sessions',
  memberSession: '/v1/app/training/sessions/:id',
  memberSessionSets: '/v1/app/training/sessions/:id/sets',
  memberSessionComplete: '/v1/app/training/sessions/:id/complete',
  memberSessionSuggestions: '/v1/app/training/sessions/:id/suggestions',
  memberSuggestionAccept: '/v1/app/training/sessions/:id/suggestions/accept',
  memberSuggestionDismiss: '/v1/app/training/sessions/:id/suggestions/dismiss',
  memberHistory: '/v1/app/training/history',
  memberVolume: '/v1/app/training/volume',
  memberRecords: '/v1/app/training/records',
  memberPreviousSet: '/v1/app/training/previous-set',
  memberPreferences: '/v1/app/training/preferences',
  memberPlates: '/v1/app/training/plates',
  memberWeight: '/v1/app/training/weight',
  memberFollowCode: '/v1/app/training/follows/code',
  memberFollows: '/v1/app/training/follows',
  memberFollowRequests: '/v1/app/training/follows/requests',
  memberFollowAnswer: '/v1/app/training/follows/:id/answer',
  memberFollowRevoke: '/v1/app/training/follows/:id/revoke',
  memberFollowWithdraw: '/v1/app/training/follows/:id/withdraw',
  memberFollowLiftBlock: '/v1/app/training/follows/:id/lift-block',
  memberPosts: '/v1/app/training/posts',
  memberPost: '/v1/app/training/posts/:id',
  memberPostWithdraw: '/v1/app/training/posts/:id/withdraw',
  memberPostComments: '/v1/app/training/posts/:id/comments',
  memberComment: '/v1/app/training/comments/:id',
  memberPostReaction: '/v1/app/training/posts/:id/reaction',
  memberFeed: '/v1/app/training/feed/:authorId',
  memberShare: '/v1/app/training/share',
  memberSharedSessions: '/v1/app/training/shared/:id/sessions',
  memberExport: '/v1/app/training/export',
  memberData: '/v1/app/training/data',
  adminPrograms: '/v1/admin/training/programs',
  adminProgram: '/v1/admin/training/programs/:id',
  adminProgramRetire: '/v1/admin/training/programs/:id/retire',
  adminProgramConfirm: '/v1/admin/training/programs/:id/confirm',
  adminExercises: '/v1/admin/training/exercises',
  adminExercise: '/v1/admin/training/exercises/:id',
  adminExerciseRetire: '/v1/admin/training/exercises/:id/retire',
  adminLaunch: '/v1/admin/training/launch',
  publicPrograms: '/v1/public/programas',
  publicProgram: '/v1/public/programas/:id',
  publicExercises: '/v1/public/exercicios',
  publicExercise: '/v1/public/exercicios/:name',
  publicSitemap: '/v1/public/training/sitemap',
  jobDrafts: '/v1/jobs/training-drafts',
} as const;

/** Fills `:name` segments of a training path; parameter names may be camelCase. */
export const trainingPath = (path: string, params: Record<string, string>): string => path.replace(
  /:([a-zA-Z]+)/gu,
  (_, name: string) => encodeURIComponent(params[name] ?? ''),
);
