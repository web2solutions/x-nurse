import { z } from 'zod';
import { productTypes } from './catalog';

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/u).max(120);
const span = z.enum(['week', 'day']);

/** A public stack. It cites products and is not itself a product (006/FR-024). */

export const stackMemberSchema = z.object({
  slug,
  name: z.string(),
  weekFrom: z.number().int().nullable(),
  weekTo: z.number().int().nullable(),
  span,
  doseMin: z.number(),
  doseMax: z.number(),
  unit: z.string(),
  frequency: z.string().nullable(),
  note: z.string().nullable(),
  productType: z.enum(productTypes).nullable(),
});

export const stackPhaseSchema = z.object({
  label: z.string(),
  weekFrom: z.number().int(),
  weekTo: z.number().int(),
  span,
});

export const stackSchema = z.object({
  slug,
  name: z.string(),
  categories: z.array(z.string()),
  risk: z.string().nullable(),
  summary: z.string(),
  phases: z.array(stackPhaseSchema),
  members: z.array(stackMemberSchema),
});

export const stackSummarySchema = stackSchema.omit({ phases: true, members: true }).extend({
  weekFrom: z.number().int().nullable(),
  weekTo: z.number().int().nullable(),
  span: span.nullable(),
  compounds: z.number().int().nonnegative(),
  /** The products it cites, so an item page can name the stacks it enters (005/FR-030). */
  memberSlugs: z.array(slug).default([]),
  controlStack: z.boolean().default(false),
});

export const stackListSchema = z.object({ stacks: z.array(stackSummarySchema) });

export const stackControlSchema = z.object({
  controlStack: z.boolean(),
});

export const stackPaths = {
  publicStacks: '/v1/public/stacks',
  publicStack: '/v1/public/stacks/:slug',
  adminControl: '/v1/admin/stacks/:slug/control',
} as const;

export const harmControlPaths = {
  publicContexts: '/v1/public/harm-control',
  adminContexts: '/v1/admin/harm-control',
  publicCollaterals: '/v1/public/collaterals',
  productFacts: '/v1/public/product-facts/:slug',
} as const;

export const harmControlContextSchema = z.object({
  id: z.string().uuid(),
  productSlug: slug,
  collateral: z.string().min(1).max(160),
  cycle: z.string().min(1).max(160).nullable(),
  complaint: z.string().min(1).max(160).nullable(),
  sex: z.enum(['female', 'male']).nullable(),
  mitigation: z.string().min(1).max(400).nullable(),
});

export const harmControlContextInputSchema = harmControlContextSchema.omit({ id: true });

export const harmControlContextListSchema = z.object({
  contexts: z.array(harmControlContextSchema),
});

const sourced = {
  sourceTitle: z.string().min(1).max(300),
  sourceUrl: z.string().url().startsWith('https://').max(400),
};

/** A collateral of harm control (023/FR-017). Its slug is the slug of its name. */
export const collateralSchema = z.object({
  slug,
  name: z.string().min(1).max(160),
  label: z.string().min(1).max(60),
  summary: z.string().min(1).max(200),
  /** What to do when no item of the catalog answers. */
  care: z.object({ text: z.string().min(1).max(300), ...sourced }).nullable(),
  /** The place of the drawn body that stands for it (023/FR-019). */
  place: slug.nullable(),
});

/**
 * A point on the skin of a drawn body, measured in front of an organ of the atlas (023/FR-019).
 * `concepts` are the ones of the Foundational Model of Anatomy the point was measured on.
 */
const bodyPointSchema = z.object({
  x: z.number().min(-1).max(1),
  y: z.number().min(-2).max(2),
  z: z.number().min(-1).max(1),
  concepts: z.array(z.string().regex(/^FMA\d+$/u)).min(1),
});

/** A place of the body, with its point in each sex that has the organ `system` shows. */
export const bodyPlaceSchema = z.object({
  slug,
  name: z.string().min(1).max(80),
  system: z.enum([
    'muscular', 'skeletal', 'cardiovascular', 'respiratory', 'digestive', 'urinary', 'nervous',
    'endocrine', 'reproductive',
  ]).nullable(),
  men: bodyPointSchema.nullable(),
  women: bodyPointSchema.nullable(),
}).refine(({ men, women }) => men !== null || women !== null);

/** A published class of products with its Portuguese name, and whether it names a plant. */
export const productClassSchema = z.object({
  name: z.string().min(1).max(160),
  label: z.string().min(1).max(160),
  plant: z.boolean(),
});

/**
 * What one public source says about one product and one collateral: that the product causes it,
 * that it is studied or indicated for it, or that it does not reach it or brings a risk there
 * (`limit`).
 * `class` means that the source speaks about the class.
 */
export const collateralEvidenceSchema = z.object({
  productSlug: slug,
  collateralSlug: slug,
  role: z.enum(['cause', 'control', 'limit']),
  scope: z.enum(['compound', 'class']),
  kind: z.enum(['label', 'meta-analysis', 'trial', 'cohort', 'review', 'case-report', 'record']),
  statement: z.string().min(1).max(300),
  ...sourced,
});

/** One collateral that leads to another one: DHT to hair loss, for example. */
export const collateralPathSchema = z.object({
  causeSlug: slug,
  effectSlug: slug,
  statement: z.string().min(1).max(300),
  ...sourced,
});

/** Where a collateral acts on the body, in whom, and how, as a source says it (023/FR-022). */
export const collateralEffectSchema = z.object({
  collateralSlug: slug,
  placeSlug: slug,
  sex: z.enum(['men', 'women', 'both']),
  what: z.string().min(1).max(80),
  how: z.string().min(1).max(200),
  /** How it shows on the hair or on the skin; null inside the body (023/FR-023). */
  look: z.enum(['hairline', 'crown', 'hair', 'spots']).nullable(),
  ...sourced,
});

export const collateralKnowledgeSchema = z.object({
  collaterals: z.array(collateralSchema),
  evidence: z.array(collateralEvidenceSchema),
  paths: z.array(collateralPathSchema),
  effects: z.array(collateralEffectSchema),
  places: z.array(bodyPlaceSchema),
  classes: z.array(productClassSchema),
});

/** One fact of a product, with the public source that says it (023/FR-018). */
export const productFactSchema = z.object({
  field: z.enum([
    'caution', 'plant', 'constituents', 'tradition', 'mechanism', 'formula', 'halfLife', 'route',
    'regulatory', 'storage', 'studies',
  ]),
  value: z.string().min(1).max(300),
  ...sourced,
});

export const productFactListSchema = z.object({ facts: z.array(productFactSchema) });

export type BodyPlace = z.infer<typeof bodyPlaceSchema>;
export type ProductClass = z.infer<typeof productClassSchema>;
export type Collateral = z.infer<typeof collateralSchema>;
export type CollateralEvidence = z.infer<typeof collateralEvidenceSchema>;
export type CollateralPath = z.infer<typeof collateralPathSchema>;
export type CollateralEffect = z.infer<typeof collateralEffectSchema>;
export type ProductFact = z.infer<typeof productFactSchema>;
export type CollateralKnowledge = z.infer<typeof collateralKnowledgeSchema>;
export type Stack = z.infer<typeof stackSchema>;
export type StackSummary = z.infer<typeof stackSummarySchema>;
export type HarmControlContext = z.infer<typeof harmControlContextSchema>;
