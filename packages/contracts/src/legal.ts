import { z } from 'zod';
import { siteRefreshStateSchema } from './operations';

/** Terms of use and privacy policy versions and acceptance (003/FR-024). */
export const legalPaths = {
  adminDocuments: '/v1/admin/legal',
  adminPublish: '/v1/admin/legal/:kind',
  publicDocuments: '/v1/public/legal',
  appPending: '/v1/app/legal/pending',
  appAccept: '/v1/app/legal/accept',
} as const;

export const legalKindSchema = z.enum(['terms', 'privacy']);

export const legalDocumentSchema = z.object({
  kind: legalKindSchema,
  version: z.number().int().min(1),
  bodyPt: z.string(),
  bodyEn: z.string(),
  changeNote: z.string().nullable(),
  publishedAt: z.string(),
  publishedByEmail: z.string().nullable(),
  acceptances: z.number().int().min(0),
});

export const legalDocumentListSchema = z.object({ documents: z.array(legalDocumentSchema) });

/** A terms or privacy publish answer: the documents plus the site refresh (002/FR-024). */
export const legalPublishSchema = legalDocumentListSchema.extend({
  siteRefresh: siteRefreshStateSchema,
});

export const legalPublishInputSchema = z.object({
  bodyPt: z.string().trim().min(20).max(100_000),
  bodyEn: z.string().trim().min(20).max(100_000),
  changeNote: z.string().max(500).nullable().optional(),
});

export const legalAcceptInputSchema = z.object({
  kind: legalKindSchema,
  version: z.number().int().min(1),
});

export type LegalKindValue = z.infer<typeof legalKindSchema>;
export type LegalDocumentView = z.infer<typeof legalDocumentSchema>;
export type LegalPublishInput = z.infer<typeof legalPublishInputSchema>;
