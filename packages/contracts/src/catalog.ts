import { z } from 'zod';
import { peptideGuideSchema } from './peptide-guide';
import { siteRefreshStateSchema } from './operations';

export { peptideGuideSchema } from './peptide-guide';

/** Catalog contracts (XNU-80): admin editing and public reads. */

const text = (max: number) => z.string().trim().max(max);
const optional = (max: number) => text(max).nullable().transform((value) => (value === '' ? null : value));

export const productTypes = ['peptide', 'steroid', 'SARM', 'supplement', 'supply', 'blend'] as const;
export const lifecycles = ['draft', 'published', 'archived'] as const;
const grade = z.enum(['A', 'B', 'C', 'D']).nullable();
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/u).max(120);
const languages = z.object({ pt: text(20_000).optional(), en: text(20_000).optional() });

export const categorySchema = z.object({
  id: z.string(),
  slug,
  nameEn: text(120).min(1),
  namePt: text(120).min(1),
  color: z.string().regex(/^#[0-9a-f]{6}$/u).nullable(),
});

export const categoryInputSchema = categorySchema.omit({ id: true });

export const productFactsSchema = z.object({
  evidenceGrade: grade,
  safetyGrade: grade,
  regulatoryStatus: optional(120),
  halfLife: optional(120),
  vialSize: optional(120),
  commonDose: optional(120),
  primaryRoute: optional(120),
  storageTemperature: optional(120),
  needsRefrigeration: z.boolean(),
  sealedShelfDays: z.number().int().min(1).max(3650)
    .nullable(),
  reconstitutedShelfDays: z.number().int().min(1).max(3650)
    .nullable(),
});

const score = z.number().int().min(0).max(10)
  .nullable();
const rate = z.number().min(0).max(100)
  .nullable();

/** Imported compound fields (006/FR-022). Missing on an old payload becomes the blank profile. */
export const productProfileSchema = z.object({
  synonyms: z.array(text(120)).max(40),
  productClass: optional(160),
  externalId: optional(80),
  doseFrequency: optional(80),
  cycleMinWeeks: z.number().int().min(0).max(520)
    .nullable(),
  cycleMaxWeeks: z.number().int().min(0).max(520)
    .nullable(),
  pctRequired: z.boolean(),
  ancillaryRequired: z.boolean(),
  weeklyDecayFactor: z.number().min(0).max(1)
    .nullable(),
  maxEfficacyWeeks: z.number().int().min(0).max(520)
    .nullable(),
  muscleGrowthScore: score,
  fatLossScore: score,
  strengthScore: score,
  enduranceScore: score,
  recoveryScore: score,
  cognitionScore: score,
  leanMassGainPerWeekMaleLb: rate,
  leanMassGainPerWeekFemaleLb: rate,
  fatLossPerWeekMaleLb: rate,
  fatLossPerWeekFemaleLb: rate,
  sourceNotes: optional(8000),
});

export const productInputSchema = z.object({
  slug,
  name: text(160).min(1),
  type: z.enum(productTypes),
  categoryId: z.string().min(1).max(64),
  facts: productFactsSchema,
  // Every product guide text of the catalog model (006 §8); each kind present must exist in
  // both languages to publish (003/FR-007, 005/FR-023). Keep the kinds equal to
  // productTextKinds of @x-nurse/domain and to the product_texts kind check.
  texts: z.object({
    summary: languages.optional(),
    description: languages.optional(),
    mechanism: languages.optional(),
    usageOverview: languages.optional(),
    usageProtocol: languages.optional(),
    dosingByObjective: languages.optional(),
    dosingProtocol: languages.optional(),
    titrationProtocol: languages.optional(),
    cycleInfo: languages.optional(),
    benefits: languages.optional(),
    risks: languages.optional(),
    contraindications: languages.optional(),
    timeline: languages.optional(),
    expectationTimeline: languages.optional(),
    applicationTechnique: languages.optional(),
    administrationSteps: languages.optional(),
    storageInstructions: languages.optional(),
    importantNotes: languages.optional(),
    combinations: languages.optional(),
    stacks: languages.optional(),
    faq: languages.optional(),
    reconstitutionSteps: languages.optional(),
    requiredMaterials: languages.optional(),
    drugInteractions: languages.optional(),
    foodTiming: languages.optional(),
    consensus: languages.optional(),
  }),
  // Absent on a save that did not show the field: the stored cycle and reconstitution stay.
  doseFrequency: optional(80).optional(),
  cycleMinWeeks: z.number().int().min(0).max(520)
    .nullable()
    .optional(),
  cycleMaxWeeks: z.number().int().min(0).max(520)
    .nullable()
    .optional(),
  reconstitution: z.array(z.object({
    vial: z.union([z.string(), z.number()]).nullable().optional(),
    ml: z.union([z.string(), z.number()]).nullable().optional(),
    concentration: z.union([z.string(), z.number()]).nullable().optional(),
  })).max(20).nullable().optional(),
  syringe: z.object({
    vial: z.union([z.string(), z.number()]).nullable().optional(),
    ml: z.union([z.string(), z.number()]).nullable().optional(),
    concentration: z.union([z.string(), z.number()]).nullable().optional(),
    units: z.union([z.string(), z.number()]).nullable().optional(),
    targetMcg: z.union([z.string(), z.number()]).nullable().optional(),
    targetUnit: z.union([z.string(), z.number()]).nullable().optional(),
    dosesPerVial: z.union([z.string(), z.number()]).nullable().optional(),
  }).nullable().optional(),
});

/** Short published guide fields a public list searches, sorts and shows on cards (C1–C5). */
export const productIndexSchema = z.object({
  synonyms: z.string().nullable(),
  casNumber: z.string().nullable(),
  peptideClass: z.string().nullable(),
  molarMass: z.number().nullable(),
  sequence: z.string().nullable(),
  mechanism: z.string().nullable(),
  hasStructure: z.boolean(),
  hasChemistry: z.boolean().default(false),
  hasTrial: z.boolean().default(false),
  drawsStructure: z.boolean().default(false),
});

/** One formula component of a compounded product (001 §8): name, quantity, unit, all required. */
export const formulaComponentSchema = z.object({
  name: text(160).min(1),
  quantity: z.number().positive().max(1_000_000),
  unit: text(40).min(1),
});

export const productSchema = productInputSchema.extend({
  id: z.string(),
  categoryId: z.string().min(1).max(64).nullable(),
  lifecycle: z.enum(lifecycles),
  contentOrigin: z.string().max(40).default('operator'),
  importedAt: z.string().nullable().default(null),
  profile: productProfileSchema.default(() => ({
    synonyms: [],
    productClass: null,
    externalId: null,
    doseFrequency: null,
    cycleMinWeeks: null,
    cycleMaxWeeks: null,
    pctRequired: false,
    ancillaryRequired: false,
    weeklyDecayFactor: null,
    maxEfficacyWeeks: null,
    muscleGrowthScore: null,
    fatLossScore: null,
    strengthScore: null,
    enduranceScore: null,
    recoveryScore: null,
    cognitionScore: null,
    leanMassGainPerWeekMaleLb: null,
    leanMassGainPerWeekFemaleLb: null,
    fatLossPerWeekMaleLb: null,
    fatLossPerWeekFemaleLb: null,
    sourceNotes: null,
  })),
  updatedAt: z.string(),
  publishedAt: z.string().nullable(),
  guide: peptideGuideSchema.optional(),
  index: productIndexSchema.optional(),
  // Group-created product fields (decision 0019 item 17); absent on an old payload.
  compounded: z.boolean().default(false),
  visibility: z.enum(['group', 'public']).default('public'),
  creatorGroupId: z.string().nullable().default(null),
  reviewedBy: z.string().nullable().default(null),
  reviewedAt: z.string().nullable().default(null),
  components: z.array(formulaComponentSchema).default([]),
  /** Binomial or published chemical name. Null until a source states one. */
  scientificName: z.string().nullable().default(null),
});

export const productListSchema = z.object({ products: z.array(productSchema) });
export const categoryListSchema = z.object({ categories: z.array(categorySchema) });

/** What a customer writes to create a compounded product for the household catalog (001/FR-006). */
export const compoundedProductInputSchema = z.object({
  name: text(160).min(1),
  components: z.array(formulaComponentSchema).min(1).max(40),
});

/** The catalog editor's review of a group product (decision 0019 item 17). */
export const reviewGroupProductInputSchema = z.object({
  visibility: z.enum(['public', 'group']),
});

/** A publish or archive answer: the product plus the site refresh state (002/FR-024). */
export const publishedProductSchema = productSchema.extend({
  siteRefresh: siteRefreshStateSchema,
  /** Set on publish (003/FR-009): the version the publication kept. Absent on archive. */
  version: z.number().int().min(1).optional(),
});

/**
 * One immutable product publication (003/FR-009, AC-009.1; decision 0019 item 13): the content
 * snapshot as it was published, who published, and when.
 */
export const productPublicationSchema = z.object({
  version: z.number().int().min(1),
  snapshot: productInputSchema,
  publishedBy: z.string().nullable(),
  publishedAt: z.string(),
});

export const productPublicationListSchema = z.object({
  publications: z.array(productPublicationSchema),
});

/** Restore copies the named version into the working copy as a draft (AC-009.1). */
export const productRestoreInputSchema = z.object({
  version: z.number().int().min(1),
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type Category = z.infer<typeof categorySchema>;
export type FormulaComponent = z.infer<typeof formulaComponentSchema>;
export type CompoundedProductInput = z.input<typeof compoundedProductInputSchema>;
export type ProductInput = z.input<typeof productInputSchema>;
export type Product = z.infer<typeof productSchema>;
export type PublishedProduct = z.infer<typeof publishedProductSchema>;
export type ProductPublication = z.infer<typeof productPublicationSchema>;
export type ProductIndex = z.infer<typeof productIndexSchema>;
export type ProductType = (typeof productTypes)[number];
export type Lifecycle = (typeof lifecycles)[number];

export const catalogPaths = {
  adminCategories: '/v1/admin/catalog/categories',
  adminProducts: '/v1/admin/catalog/products',
  adminProduct: '/v1/admin/catalog/products/:id',
  adminPublish: '/v1/admin/catalog/products/:id/publish',
  adminArchive: '/v1/admin/catalog/products/:id/archive',
  adminHistory: '/v1/admin/catalog/products/:id/history',
  adminRestore: '/v1/admin/catalog/products/:id/restore',
  adminGroupProducts: '/v1/admin/catalog/group-products',
  adminReviewGroupProduct: '/v1/admin/catalog/products/:id/review',
  adminProductProvenance: '/v1/admin/catalog/products/:id/provenance',
  adminProductProvenanceConfirm: '/v1/admin/catalog/products/:id/provenance/confirm',
  adminImportRuns: '/v1/admin/catalog/import-runs',
  adminProvenanceIssues: '/v1/admin/catalog/provenance-issues',
  appProducts: '/v1/app/products',
  publicProducts: '/v1/public/catalog/products',
  publicProduct: '/v1/public/catalog/products/:slug',
  publicCategories: '/v1/public/catalog/categories',
} as const;

export const productFieldValueSchema = z.object({
  id: z.string(),
  field: z.string(),
  value: z.string(),
  class: z.string(),
  sourceKey: z.string(),
  importedAt: z.string(),
  chosen: z.boolean(),
  confirmed: z.boolean(),
  factKind: z.string(),
  citationCid: z.string().nullable(),
  citationTitle: z.string().nullable(),
  citationJournal: z.string().nullable(),
  citationYear: z.number().int().nullable(),
  citationPublicId: z.string().nullable(),
  revision: z.number().int().positive(),
});

export const provenanceFieldSchema = z.object({
  field: z.string(),
  outcome: z.enum(['agreement', 'conflict', 'gap', 'distinct']),
});

export const identityPairSchema = z.object({
  id: z.string(),
  leftSlug: z.string(),
  rightSlug: z.string(),
  reason: z.string(),
  status: z.enum(['open', 'resolved']),
  recordedAt: z.string(),
});

export const productProvenanceSchema = z.object({
  values: z.array(productFieldValueSchema),
  fields: z.array(provenanceFieldSchema),
  identityPairs: z.array(identityPairSchema),
});

export const openIssueSchema = z.object({
  kind: z.enum(['conflict', 'gap', 'identity']),
  productId: z.string().nullable(),
  slug: z.string().nullable(),
  name: z.string().nullable(),
  field: z.string().nullable(),
  leftSlug: z.string().nullable(),
  rightSlug: z.string().nullable(),
  reason: z.string().nullable(),
});

export const provenanceIssueListSchema = z.object({
  issues: z.array(openIssueSchema),
});

export const confirmProductFieldSchema = z.object({
  field: z.string().min(1).max(80),
  valueId: z.string().uuid(),
  revision: z.number().int().positive(),
});

export const importRunSchema = z.object({
  id: z.string(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  status: z.enum(['running', 'succeeded', 'failed']),
  createdCount: z.number().int(),
  updatedCount: z.number().int(),
  skippedCount: z.number().int(),
  failedCount: z.number().int(),
});

export const importRunListSchema = z.object({
  runs: z.array(importRunSchema),
});

/** Fills `:name` segments of a catalog path. */
export const catalogPath = (path: string, params: Record<string, string>): string => path.replace(
  /:([a-z]+)/gu,
  (_, name: string) => encodeURIComponent(params[name] ?? ''),
);
