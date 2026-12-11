import { z } from 'zod';

/** Editorial content of the backoffice (003/FR-007, FR-009, FR-010, FR-024 to FR-029). */
export const contentPaths = {
  adminCategories: '/v1/admin/content/categories/:kind',
  adminCategory: '/v1/admin/content/categories/:kind/:id',
} as const;

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/u).max(120);
const name = z.string().trim().min(1).max(120);

export const categoryKindSchema = z.enum(['product', 'guide']);

export const contentCategorySchema = z.object({
  id: z.string(),
  kind: categoryKindSchema,
  slug,
  nameEn: z.string(),
  namePt: z.string(),
  color: z.string().nullable(),
  usage: z.number().int(),
});

export const contentCategoryInputSchema = z.object({
  slug,
  nameEn: name,
  namePt: name,
  color: z.string().regex(/^#[0-9a-f]{6}$/u).nullable().default(null),
});

export const contentCategoryListSchema = z.object({ categories: z.array(contentCategorySchema) });

export type CategoryKindValue = z.infer<typeof categoryKindSchema>;
export type ContentCategoryView = z.infer<typeof contentCategorySchema>;
export type ContentCategoryInput = z.input<typeof contentCategoryInputSchema>;
