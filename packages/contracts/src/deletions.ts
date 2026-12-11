import { z } from 'zod';

/** Account deletion on request (003/FR-013, decision 0019 item 6). */
export const deletionPaths = {
  adminDeletions: '/v1/admin/deletions',
  adminDeletionCancel: '/v1/admin/deletions/:id/cancel',
  adminDeletionComplete: '/v1/admin/deletions/:id/complete',
  appDeletionConfirm: '/v1/app/deletion/confirm',
} as const;

export const deletionStateSchema = z.enum([
  'pending_confirmation', 'confirmed', 'completed', 'cancelled', 'expired',
]);

export const deletionRequestSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  accountEmail: z.string().nullable(),
  state: deletionStateSchema,
  reason: z.string(),
  requestedVia: z.enum(['app', 'support']),
  requestedByOperatorEmail: z.string().nullable(),
  requestedAt: z.string(),
  expiresAt: z.string(),
  confirmedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
});

export const deletionListSchema = z.object({ requests: z.array(deletionRequestSchema) });

export const deletionCreatedSchema = z.object({
  request: deletionRequestSchema,
  mailSent: z.boolean(),
});

export const deletionInputSchema = z.object({
  accountId: z.string().uuid(),
  reason: z.string().trim().min(10).max(500),
});

export const deletionCompleteInputSchema = z.object({
  confirmEmail: z.string().trim().min(3).max(254),
});

export const deletionConfirmInputSchema = z.object({ token: z.string().min(16).max(200) });

export type DeletionState = z.infer<typeof deletionStateSchema>;
export type DeletionRequestView = z.infer<typeof deletionRequestSchema>;
