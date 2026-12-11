import { z } from 'zod';

/**
 * Support account search and the aggregate dashboard (003/FR-011, FR-021; XNU-94). The search
 * answer carries identifiers and group counts only — health data stays behind the justified,
 * audited reveal of FR-012 — and the dashboard aggregates contain no personal datum at all.
 */
export const backofficePaths = {
  adminAccounts: '/v1/admin/accounts',
  adminDashboard: '/v1/admin/dashboard',
  adminResendConfirmation: '/v1/admin/accounts/:id/resend-confirmation',
  adminSendRecovery: '/v1/admin/accounts/:id/send-recovery',
} as const;

/** The answer of a support mail (003/FR-014): false when the mail failed and can be retried. */
export const supportMailSchema = z.object({ mailSent: z.boolean() });

export type SupportMail = z.infer<typeof supportMailSchema>;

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
  signUpsPerDay: z.array(dayCountSchema),
  confirmedDosesPerDay: z.array(dayCountSchema),
});

export type AdminAccount = z.infer<typeof adminAccountSchema>;
export type AdminAccountSearch = z.infer<typeof adminAccountSearchSchema>;
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
export type DayCount = z.infer<typeof dayCountSchema>;
