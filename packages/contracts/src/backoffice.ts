import { z } from 'zod';

/**
 * Support account search and the aggregate dashboard (003/FR-011, FR-021; XNU-94). The search
 * answer carries identifiers and group counts only — health data stays behind the justified,
 * audited reveal of FR-012 — and the dashboard aggregates contain no personal datum at all.
 */
export const backofficePaths = {
  adminAccounts: '/v1/admin/accounts',
  adminDashboard: '/v1/admin/dashboard',
  adminBiNutrition: '/v1/admin/bi/nutrition',
  adminBiPharmacology: '/v1/admin/bi/pharmacology',
  adminBiSports: '/v1/admin/bi/sports',
  adminBiHarm: '/v1/admin/bi/harm',
  adminResendConfirmation: '/v1/admin/accounts/:id/resend-confirmation',
  adminSendRecovery: '/v1/admin/accounts/:id/send-recovery',
  adminAccountReveals: '/v1/admin/accounts/:id/reveals',
  adminAccountMembers: '/v1/admin/accounts/:id/members',
  adminReveal: '/v1/admin/reveals/:id',
  adminRevealMinutes: '/v1/admin/settings/reveal-minutes',
} as const;

/** The sealed health kinds of decision 0019 item 10 (003/FR-012). */
export const revealKindSchema = z.enum(['dose_note', 'health_profile', 'lab_result', 'measurement']);

/** One sealed item, masked: never its content. */
export const sealedItemSchema = z.object({
  memberId: z.string(),
  memberName: z.string(),
  kind: revealKindSchema,
  itemId: z.string(),
  onDay: z.string(),
  reveal: z.object({ id: z.string(), expiresAt: z.string() }).nullable(),
});

export const revealsListingSchema = z.object({
  revealMinutes: z.number().int().min(5).max(60),
  items: z.array(sealedItemSchema),
});

export const revealRequestSchema = z.object({
  kind: revealKindSchema,
  itemId: z.string().uuid(),
  justification: z.string().trim().min(10).max(500),
});

export const revealOpenedSchema = z.object({ id: z.string(), expiresAt: z.string() });

export const revealedContentSchema = z.object({
  fields: z.array(z.object({ field: z.string(), value: z.string() })),
});

export const revealMinutesSchema = z.object({ minutes: z.number().int().min(5).max(60) });

export type RevealKind = z.infer<typeof revealKindSchema>;
export type SealedItemView = z.infer<typeof sealedItemSchema>;
export type RevealsListingView = z.infer<typeof revealsListingSchema>;
export type RevealOpened = z.infer<typeof revealOpenedSchema>;
export type RevealedContent = z.infer<typeof revealedContentSchema>;

/** The answer of a support mail (003/FR-014): false when the mail failed and can be retried. */
export const supportMailSchema = z.object({ mailSent: z.boolean() });

export type SupportMail = z.infer<typeof supportMailSchema>;

/** One member of the account's group as support may see it (003/FR-013; XNU-153). */
export const groupMemberSchema = z.object({
  memberId: z.string(),
  name: z.string(),
  /** The member's own account (decision 0011); null while they have none. */
  accountId: z.string().nullable(),
});

export const groupMemberListSchema = z.object({ members: z.array(groupMemberSchema) });

export type GroupMember = z.infer<typeof groupMemberSchema>;

export const adminAccountSchema = z.object({
  id: z.string(),
  email: z.string(),
  groupId: z.string(),
  groupTimeZone: z.string().nullable(),
  members: z.number().int().nonnegative(),
  items: z.number().int().nonnegative(),
  protocols: z.number().int().nonnegative(),
  status: z.enum(['active', 'pending']),
  createdAt: z.string(),
  lastAccess: z.string().nullable(),
});

export const adminAccountSearchSchema = z.object({
  accounts: z.array(adminAccountSchema),
  total: z.number().int().nonnegative(),
});

export const dayCountSchema = z.object({
  day: z.string(),
  count: z.number().int().nonnegative(),
});

export const adminDashboardSchema = z.object({
  accounts: z.number().int().nonnegative(),
  groups: z.number().int().nonnegative(),
  activeAccounts: z.number().int().nonnegative(),
  items: z.number().int().nonnegative(),
  activeProtocols: z.number().int().nonnegative(),
  publishedProducts: z.number().int().nonnegative(),
  failedRuns: z.number().int().nonnegative(),
  signUpsPerDay: z.array(dayCountSchema),
  confirmedDosesPerDay: z.array(dayCountSchema),
});

const count = z.number().int().nonnegative();

export const nutritionBiSchema = z.object({
  diaryRecords: count,
  diaryAccounts: count,
  diaryDays: count,
  foods: z.array(z.object({
    id: z.string(),
    records: count,
  })),
});

export const stockUseSchema = z.object({
  productId: z.string(),
  name: z.string(),
  slug: z.string(),
  type: z.string(),
  houses: count,
  items: count,
  activeProtocols: count,
});

export const pharmacologyBiSchema = z.object({
  stock: z.array(stockUseSchema),
  publishedPeptides: count,
  peptidesInStock: count,
  reconstitutions: count,
  activePeptideProtocols: count,
  peptideDosesTaken: count,
  peptideDosesPending: count,
  peptideDosesRejected: count,
});

export const sportsBiSchema = z.object({
  completedSessions: count,
  routines: count,
  programsStarted: count,
  sets: count,
  exercises: z.array(z.object({
    name: z.string(),
    sets: count,
  })),
});

export const harmBiSchema = z.object({
  stock: z.array(stockUseSchema),
});

export type NutritionBi = z.infer<typeof nutritionBiSchema>;
export type PharmacologyBi = z.infer<typeof pharmacologyBiSchema>;
export type SportsBi = z.infer<typeof sportsBiSchema>;
export type HarmBi = z.infer<typeof harmBiSchema>;
export type StockUse = z.infer<typeof stockUseSchema>;

export type AdminAccount = z.infer<typeof adminAccountSchema>;
export type AdminAccountSearch = z.infer<typeof adminAccountSearchSchema>;
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
export type DayCount = z.infer<typeof dayCountSchema>;
