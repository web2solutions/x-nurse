import { z } from 'zod';

/** Customer feedback (001 "Feedback"; 003/FR-015, AC-015.1). */
export const feedbackPaths = {
  appFeedback: '/v1/app/feedback',
  adminFeedback: '/v1/admin/feedback',
  adminFeedbackState: '/v1/admin/feedback/:id/state',
  adminFeedbackNotes: '/v1/admin/feedback/:id/notes',
} as const;

export const feedbackCategorySchema = z.enum(['bug', 'suggestion', 'usage', 'other']);
export const feedbackStateSchema = z.enum(['new', 'read', 'resolved', 'archived']);

export const feedbackInputSchema = z.object({
  stars: z.number().int().min(1).max(5)
    .nullable()
    .default(null),
  category: feedbackCategorySchema.default('other'),
  message: z.string().trim().min(1).max(2000),
  allowContact: z.boolean().default(true),
});

export const feedbackSentSchema = z.object({ id: z.string() });

export const feedbackNoteSchema = z.object({
  id: z.string(),
  operatorEmail: z.string().nullable(),
  body: z.string(),
  createdAt: z.string(),
});

export const feedbackEntrySchema = z.object({
  id: z.string(),
  stars: z.number().int().nullable(),
  category: feedbackCategorySchema,
  message: z.string(),
  allowContact: z.boolean(),
  contactEmail: z.string().nullable(),
  state: feedbackStateSchema,
  sentAt: z.string(),
  updatedAt: z.string(),
  notes: z.array(feedbackNoteSchema),
});

export const feedbackListSchema = z.object({ entries: z.array(feedbackEntrySchema) });
export const feedbackStateInputSchema = z.object({ state: feedbackStateSchema });
export const feedbackNoteInputSchema = z.object({ body: z.string().trim().min(1).max(1000) });

export type FeedbackCategoryValue = z.infer<typeof feedbackCategorySchema>;
export type FeedbackStateValue = z.infer<typeof feedbackStateSchema>;
export type FeedbackInputValue = z.input<typeof feedbackInputSchema>;
export type FeedbackEntryView = z.infer<typeof feedbackEntrySchema>;
