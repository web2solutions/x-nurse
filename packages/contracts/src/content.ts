import { z } from 'zod';
import { siteRefreshStateSchema } from './operations';

/** Editorial content of the backoffice (003/FR-007, FR-009, FR-010, FR-024 to FR-029). */
export const contentPaths = {
  adminCategories: '/v1/admin/content/categories/:kind',
  adminCategory: '/v1/admin/content/categories/:kind/:id',
  adminEntries: '/v1/admin/editorial/:kind',
  adminEntry: '/v1/admin/editorial/:kind/:id',
  adminEntryPublish: '/v1/admin/editorial/:kind/:id/publish',
  adminEntryWithdraw: '/v1/admin/editorial/:kind/:id/withdraw',
  adminEntryHistory: '/v1/admin/editorial/:kind/:id/history',
  adminEntryRestore: '/v1/admin/editorial/:kind/:id/restore',
  publicEntries: '/v1/public/editorial/:kind',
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

/** Glossary terms, guide articles, and news (003/FR-009, FR-010, FR-025, FR-026). */
export const editorialKindSchema = z.enum(['term', 'article', 'news']);

const words = (max: number) => z.string().max(max).nullable().optional();
const id = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).nullable().optional();

export const editorialFieldSchemas = {
  term: z.object({
    categoryId: id.nullable().optional(),
    termPt: words(120),
    termEn: words(120),
    definitionPt: words(2000),
    definitionEn: words(2000),
  }),
  article: z.object({
    categoryId: id.nullable().optional(),
    titlePt: words(200),
    titleEn: words(200),
    summaryPt: words(600),
    summaryEn: words(600),
    bodyPt: words(40_000),
    bodyEn: words(40_000),
    articleDate: day,
    relatedProducts: z.array(id).max(20).optional(),
    relatedTerms: z.array(id).max(40).optional(),
  }),
  news: z.object({
    titlePt: words(200),
    titleEn: words(200),
    summaryPt: words(600),
    summaryEn: words(600),
    source: words(200),
    destination: z.string().max(2000).regex(/^https:\/\/\S+$/u).nullable()
      .optional()
      .or(z.literal('').transform(() => null)),
    newsDate: day,
    scheduledAt: z.iso.datetime().nullable().optional(),
  }),
} as const;

const fieldValue = z.union([z.string(), z.array(z.string()), z.null()]);

export const editorialEntrySchema = z.object({
  id: z.string(),
  kind: editorialKindSchema,
  slug: z.string(),
  state: z.enum(['draft', 'published', 'archived', 'scheduled', 'withdrawn']),
  fields: z.record(z.string(), fieldValue),
  origin: z.enum(['operator', 'import']),
  updatedAt: z.string(),
  publishedAt: z.string().nullable(),
  /** News only: the withdrawal moment, null while the item is not withdrawn (0019 item 16). */
  withdrawnAt: z.string().nullable(),
  version: z.number().int(),
  changed: z.boolean(),
});

export const editorialListSchema = z.object({ entries: z.array(editorialEntrySchema) });

/** A publish or withdraw answer: the entry plus the site refresh state (002/FR-024). */
export const editorialWriteSchema = editorialEntrySchema.extend({
  siteRefresh: siteRefreshStateSchema.optional(),
});
export type EditorialWriteView = z.infer<typeof editorialWriteSchema>;

export const publicationSchema = z.object({
  version: z.number().int(),
  slug: z.string(),
  fields: z.record(z.string(), fieldValue),
  publishedAt: z.string(),
  publishedByEmail: z.string().nullable(),
  visibleFrom: z.string(),
});

export const publicationListSchema = z.object({ publications: z.array(publicationSchema) });

export const publicEntrySchema = z.object({
  slug: z.string(),
  version: z.number().int(),
  visibleFrom: z.string(),
  fields: z.record(z.string(), fieldValue),
});

export const publicEntryListSchema = z.object({ entries: z.array(publicEntrySchema) });

export const restoreInputSchema = z.object({ version: z.number().int().min(1) });

/**
 * Addresses under `/guia` that belong to a page of the site (005/FR-028, AC-028.5): the guide of
 * each public domain and the reconstitution guide. A guide article cannot take one of them.
 */
export const reservedGuideSlugs = [
  'peptideos', 'esteroides', 'sarms', 'suplementos', 'insumos', 'controle-de-danos',
  'stacks', 'alimentos',
  'exercicios', 'programas', 'reconstituicao',
] as const;

export const editorialDraftSchema = z.object({ slug, fields: z.record(z.string(), z.unknown()) });

export type EditorialKindValue = z.infer<typeof editorialKindSchema>;
export type EditorialEntryView = z.infer<typeof editorialEntrySchema>;
export type PublicationView = z.infer<typeof publicationSchema>;
export type PublicEntryView = z.infer<typeof publicEntrySchema>;
export type EditorialFieldValues = Record<string, string | string[] | null>;

/** Curated comparison pairs (003/FR-028, 005/FR-008). */
export const pairPaths = {
  adminPairs: '/v1/admin/comparison-pairs/:category',
  adminPair: '/v1/admin/comparison-pairs/:category/:id',
  publicPairs: '/v1/public/catalog/categories/:slug/pairs',
} as const;

const pairProduct = z.object({ id: z.string(), slug: z.string(), name: z.string() });

export const comparisonPairSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  first: pairProduct,
  second: pairProduct,
  createdAt: z.string(),
});

export const pairListSchema = z.object({ pairs: z.array(comparisonPairSchema) });
export const pairInputSchema = z.object({
  products: z.tuple([z.string().uuid(), z.string().uuid()]),
});

export type ComparisonPairView = z.infer<typeof comparisonPairSchema>;
