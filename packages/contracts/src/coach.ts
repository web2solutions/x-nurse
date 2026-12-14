import { z } from 'zod';

export const coachPaths = {
  rank: '/v1/app/training/rank',
  cycleEstimate: '/v1/app/cycle-estimate',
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
