import { z } from 'zod';
import { dietOccasions, dietSlugs } from './nutrition';

/** The states of a recipe in the review (037, section 8), in the order they are worked through. */
export const recipeReviewStates = [
  'reread', 'waiting', 'correct', 'blocked', 'approved', 'refused', 'retired',
] as const;

const state = z.enum(recipeReviewStates);
const occasion = z.enum(dietOccasions);
const dietSlug = z.enum(dietSlugs);
const dayKind = z.enum(['training', 'rest']);
const nutrient = z.enum(['calories', 'protein', 'carbohydrate', 'fat', 'fiber', 'sodium']);
const revision = z.number().int().min(0);
const decision = z.enum(['approve', 'correct', 'refuse']);

export const recipeReviewPaths = {
  list: '/v1/admin/recipes',
  one: '/v1/admin/recipes/:id',
  impact: '/v1/admin/recipes/:id/impact',
  decisions: '/v1/admin/recipes/:id/decisions',
  undo: '/v1/admin/recipes/:id/undo',
  preparation: '/v1/admin/recipes/:id/preparation',
  preparationCheck: '/v1/admin/recipes/:id/preparation/check',
} as const;

/** The size of a note and of a preparation (037/FR-007, FR-028). */
export const recipeReviewLimits = {
  note: { least: 3, most: 1000 },
  steps: { least: 1, most: 12 },
  step: { least: 3, most: 400 },
  minutes: { least: 1, most: 1440 },
} as const;

const step = z.object({
  text: z.string().trim().min(recipeReviewLimits.step.least).max(recipeReviewLimits.step.most),
  minutes: z.number().int().min(recipeReviewLimits.minutes.least)
    .max(recipeReviewLimits.minutes.most)
    .nullable(),
});
const steps = z.array(step).min(recipeReviewLimits.steps.least)
  .max(recipeReviewLimits.steps.most);

export const recipeReviewFilterSchema = z.object({
  q: z.string().trim().max(120).optional(),
  state: state.optional(),
  occasion: occasion.optional(),
  diet: dietSlug.optional(),
});

/** The note is measured by the use case, which knows when a decision needs one. */
export const recipeDecisionInputSchema = z.object({
  revision,
  decision,
  note: z.string().max(4000).optional(),
  replacements: z.array(z.object({ diet: dietSlug, dayKind, recipeId: z.uuid() }))
    .max(40).optional(),
});

export const recipeUndoInputSchema = z.object({ revision });

export const recipePreparationInputSchema = z.object({ revision, steps, approve: z.boolean() });

/** While it is written, a step may still be too short. */
export const recipePreparationCheckInputSchema = z.object({
  steps: z.array(z.string().max(recipeReviewLimits.step.most))
    .max(recipeReviewLimits.steps.most),
});

export const recipePreparationCheckSchema = z.object({ unnamed: z.array(z.string()) });

const entry = {
  id: z.uuid(),
  name: z.string(),
  state,
  occasion,
  calories: z.number().nullable(),
  /** Whether members find it. */
  published: z.boolean(),
};

export const recipeReviewListSchema = z.object({
  counts: z.array(z.object({ state, count: z.number().int() })),
  recipes: z.array(z.object(entry)),
});

export const recipeReviewDetailSchema = z.object({
  ...entry,
  slug: z.string(),
  revision,
  content: z.object({
    name: z.string(),
    occasion,
    yieldPortions: z.number(),
    diets: z.array(dietSlug),
    phase: z.number().int().nullable(),
    /** The grams of the whole recipe. */
    items: z.array(z.object({ foodName: z.string(), grams: z.number() })),
    steps: z.array(z.object({ text: z.string(), minutes: z.number().nullable() })),
  }),
  /** The group of each food, for the drawing. Null when the catalog lacks the food. */
  categories: z.record(z.string(), z.string().nullable()),
  /** The operator who wrote this version. Null when it came with the file. */
  writtenBy: z.string().nullable(),
  firstSeenAt: z.string(),
  findings: z.object({
    amounts: z.array(z.object({
      nutrient, amount: z.number().nullable(), unknownIn: z.array(z.string()),
    })),
    limits: z.array(z.object({
      nutrient: z.enum(['calories', 'carbohydrate', 'sodium']),
      diet: dietSlug.nullable(),
      kind: z.enum(['least', 'most']),
      limit: z.number(),
      amount: z.number().nullable(),
      standing: z.enum(['kept', 'close', 'broken']),
    })),
  }),
  broken: z.object({ reason: z.string(), detail: z.string() }).nullable(),
  notes: z.array(z.string()),
  differences: z.array(z.object({
    part: z.enum(['name', 'occasion', 'yield', 'diets', 'phase', 'food', 'step']),
    of: z.string().nullable(),
    before: z.string().nullable(),
    after: z.string().nullable(),
  })),
  menus: z.array(z.object({ diet: dietSlug, dayKind, occasion })),
  history: z.array(z.object({
    id: z.string(),
    kind: z.enum(['approve', 'correct', 'refuse', 'undo', 'written', 'arrived']),
    at: z.string(),
    operator: z.string().nullable(),
    note: z.string().nullable(),
    versionId: z.string(),
    undone: z.boolean(),
  })),
});

export const recipeImpactSchema = z.object({
  days: z.array(z.object({
    diet: dietSlug,
    dietName: z.string(),
    dayKind,
    occasion,
    options: z.array(z.object({
      id: z.uuid(), name: z.string(), calories: z.number().nullable(),
    })),
  })),
  /** How many published recipes each diet keeps without this one. */
  diets: z.array(z.object({ slug: dietSlug, name: z.string(), left: z.number().int() })),
});

export const recipeReviewSavedSchema = z.object({ revision, state });

export type RecipeReviewStateName = z.infer<typeof state>;
export type RecipeReviewFilterInput = z.infer<typeof recipeReviewFilterSchema>;
export type RecipeDecisionBody = z.infer<typeof recipeDecisionInputSchema>;
export type RecipePreparationBody = z.infer<typeof recipePreparationInputSchema>;
export type RecipeReviewListView = z.infer<typeof recipeReviewListSchema>;
export type RecipeReviewDetailView = z.infer<typeof recipeReviewDetailSchema>;
export type RecipeImpactView = z.infer<typeof recipeImpactSchema>;
export type RecipeReviewSaved = z.infer<typeof recipeReviewSavedSchema>;
