import { z } from 'zod';

export const coachPaths = {
  rank: '/v1/app/training/rank',
  cycleEstimate: '/v1/app/cycle-estimate',
  cycleEstimatePreview: '/v1/app/cycle-estimate/preview',
  cycleEstimates: '/v1/app/cycle-estimates',
  citations: '/v1/admin/products/:id/citations',
  memberCitations: '/v1/app/products/:id/citations',
  exerciseVideo: '/v1/app/exercises/:id/video',
  adminExerciseVideo: '/v1/admin/exercises/:id/video',
  publicExerciseVideo: '/v1/public/exercises/:name/video',
  publicCitations: '/v1/public/products/:id/citations',
  posts: '/v1/app/posts',
  post: '/v1/app/posts/:id',
  account: '/v1/app/account',
  supportAccount: '/v1/admin/accounts/:id',
} as const;

export const rankRowSchema = z.object({
  accountId: z.string(),
  displayName: z.string(),
  completedSessions: z.number().int().nonnegative(),
  reactionCount: z.number().int().nonnegative(),
});

export const rankListSchema = z.object({ rows: z.array(rankRowSchema) });

export const cycleEndSchema = z.object({
  amountMg: z.string(),
  vials: z.number().int(),
  costUsd: z.string(),
  priceUsed: z.enum(['primary', 'second']),
});

export const cycleEstimateResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('estimated'),
    label: z.literal('estimate'),
    notice: z.literal('not-an-offer-or-member-dose'),
    low: cycleEndSchema,
    high: cycleEndSchema,
  }),
  z.object({ status: z.literal('omitted'), reason: z.string() }),
  z.object({ status: z.literal('refused'), reason: z.literal('too-many-vials') }),
]);

const estimateLevelSchema = z.object({
  name: z.string(),
  doseText: z.string(),
  frequencyText: z.string(),
  durationText: z.string(),
  frequencyChoices: z.array(z.string()),
});

export const cycleBoardSchema = z.object({
  compounds: z.array(z.object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    doseText: z.string(),
    frequencyText: z.string(),
    frequencyChoices: z.array(z.string()),
    durationText: z.string(),
    vialText: z.string(),
    vialChoices: z.array(z.string()),
    priceUsd: z.number().nullable(),
    secondPriceUsd: z.number().nullable(),
    levels: z.array(estimateLevelSchema),
  })),
  protocols: z.array(z.object({
    id: z.string(),
    name: z.string(),
    productId: z.string().nullable(),
    doseText: z.string(),
    frequencyText: z.string(),
    durationText: z.string(),
    vialText: z.string(),
    stockMg: z.number().nullable(),
  })),
  stacks: z.array(z.object({
    slug: z.string(),
    name: z.string(),
    members: z.array(z.object({
      slug: z.string(),
      name: z.string(),
      doseText: z.string(),
      frequencyText: z.string(),
      durationText: z.string(),
      frequencyChoices: z.array(z.string()),
    })),
  })),
});

export const savedEstimateSchema = z.object({
  id: z.string(),
  lowAmountMg: z.string(),
  lowVials: z.number(),
  lowCostUsd: z.string(),
  lowPriceUsed: z.enum(['primary', 'second']),
  highAmountMg: z.string(),
  highVials: z.number(),
  highCostUsd: z.string(),
  highPriceUsed: z.enum(['primary', 'second']),
  notice: z.string(),
  createdAt: z.string(),
  productName: z.string().nullable(),
});

export const savedEstimateListSchema = z.object({
  estimates: z.array(savedEstimateSchema),
});

export const citationViewSchema = z.object({
  chemicalKey: z.string(),
  citationClass: z.enum(['pubchem', 'pubmed', 'publication', 'community']),
  title: z.string(),
  journal: z.string().nullable(),
  year: z.number().nullable(),
  publicId: z.string().nullable(),
  fact: z.string(),
  labeledCommunity: z.boolean(),
});

export const citationListSchema = z.object({ citations: z.array(citationViewSchema) });

export const videoStateSchema = z.discriminatedUnion('available', [
  z.object({ available: z.literal(false), reason: z.literal('no-rights-cleared-file') }),
  z.object({
    available: z.literal(true),
    contentType: z.enum(['video/mp4', 'video/webm']),
    byteLength: z.number().int().positive(),
  }),
]);

export const memberPostSchema = z.object({
  id: z.string(),
  area: z.enum(['looksmaxxing', 'blog']),
  title: z.string(),
  body: z.string(),
  createdAt: z.string(),
});

export const memberPostListSchema = z.object({ posts: z.array(memberPostSchema) });

export type RankRow = z.infer<typeof rankRowSchema>;
export type MemberPostView = z.infer<typeof memberPostSchema>;
export type VideoState = z.infer<typeof videoStateSchema>;
