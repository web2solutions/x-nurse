import { z } from 'zod';

/** Prescription suggestions, acceptance, Coach consent, and operator invitations (025). */

export const prescriptionPaths = {
  member: '/v1/app/prescriptions',
  export: '/v1/app/prescriptions/export',
  accept: '/v1/app/prescriptions/:id/accept',
  dismiss: '/v1/app/prescriptions/:id/dismiss',
  coach: '/v1/app/coach',
  coachClients: '/v1/app/coach/clients',
  coachConsent: '/v1/app/coach/clients/:id/consent',
  coachWithdraw: '/v1/app/coach/clients/:id/withdraw',
  coachSuggest: '/v1/app/coach/clients/:id/suggestions',
  coachSupervise: '/v1/app/coach/clients/:id',
  professionalSuggest: '/v1/professional/people/:id/suggestions',
  adminInvitations: '/v1/admin/professional-invitations',
} as const;

export const professionalKinds = [
  'physician', 'nutrologist', 'nutritionist', 'personal-trainer',
] as const;

export const prescriptionPartSchema = z.enum(['nutrition', 'training', 'dose']);

export const suggestionBodySchema = z.object({
  dietSlug: z.string().nullable(),
  targetCalories: z.number().nullable(),
  menu: z.array(z.string()),
  trainingTitle: z.string().nullable(),
  trainingLoadKg: z.number().nullable(),
  substance: z.string().nullable().default(null),
  protocolId: z.string().nullable().default(null),
  doseText: z.string().nullable(),
  doseRange: z.string().nullable(),
  frequencyText: z.string().nullable(),
  weekday: z.number().int().min(0)
    .max(6)
    .nullable()
    .default(null),
});

/** Identifies the content of a suggestion as the member saw it (025/FR-024). */
export const suggestionVersionSchema = z.string().regex(/^[0-9a-f]{64}$/u);

export const suggestionViewSchema = z.object({
  id: z.string(),
  authorKind: z.enum(['platform', 'coach', 'professional']),
  authorName: z.string(),
  authorDetail: z.string(),
  state: z.enum(['open', 'accepted', 'dismissed']),
  accepted: z.literal(false).or(z.boolean()),
  acceptedParts: z.array(prescriptionPartSchema),
  version: suggestionVersionSchema,
  body: suggestionBodySchema,
});

export const prescriptionBoardSchema = z.object({
  notice: z.string(),
  suggestions: z.array(suggestionViewSchema),
  coach: z.boolean(),
  pendingConsents: z.array(z.object({
    id: z.string(), coachName: z.string(),
  })),
  activeCoaches: z.array(z.object({
    id: z.string(), coachName: z.string(),
  })),
  clients: z.array(z.object({
    id: z.string(), email: z.string(), state: z.string(), name: z.string().nullable(),
  })),
  history: z.array(suggestionViewSchema),
});

export const prescriptionExportSchema = z.object({
  suggestions: z.array(suggestionViewSchema),
  acceptance: z.object({
    dietSlug: z.string().nullable(),
    targetCalories: z.number().nullable(),
    trainingLoadKg: z.number().nullable(),
  }).nullable(),
});

export const acceptInputSchema = z.object({
  parts: z.array(prescriptionPartSchema).min(1),
  version: suggestionVersionSchema,
});

export const coachInviteSchema = z.object({
  email: z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u),
});

export const coachRoleSchema = z.object({
  coach: z.literal(true),
});

/** What a Coach or a professional writes. Only the platform names a protocol (025/FR-023). */
export const suggestionWriteSchema = suggestionBodySchema
  .omit({ protocolId: true })
  .extend({
    substance: z.string().trim().min(1)
      .max(160)
      .nullable(),
  })
  .partial();

export const professionalInviteSchema = z.object({
  email: z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u),
  name: z.string().trim().min(1).max(120),
  kind: z.enum(professionalKinds),
  country: z.string().trim().min(2).max(56),
  authority: z.string().trim().min(2).max(80),
  registration: z.string().trim().min(1).max(30),
});

export type PrescriptionBoard = z.infer<typeof prescriptionBoardSchema>;
export type PrescriptionExport = z.infer<typeof prescriptionExportSchema>;
export type SuggestionView = z.infer<typeof suggestionViewSchema>;
export type AcceptInput = z.infer<typeof acceptInputSchema>;
export type ProfessionalInviteInput = z.infer<typeof professionalInviteSchema>;
