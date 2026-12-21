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

export type Stack = z.infer<typeof stackSchema>;
export type StackSummary = z.infer<typeof stackSummarySchema>;
export type HarmControlContext = z.infer<typeof harmControlContextSchema>;
