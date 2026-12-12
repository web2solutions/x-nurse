import { z } from 'zod';

/** Affiliate finance (003/FR-016, FR-017). */
export const affiliatePaths = {
  adminAffiliates: '/v1/admin/affiliates',
  adminAffiliate: '/v1/admin/affiliates/:id',
  adminCommission: '/v1/admin/affiliates/:id/commissions/:item',
  adminPayout: '/v1/admin/affiliates/:id/payouts/:item',
  adminCommissionSetting: '/v1/admin/affiliate-commission',
  /** The affiliate's own side (001/FR-037). */
  appAffiliate: '/v1/app/affiliate',
  appPayouts: '/v1/app/affiliate/payouts',
  publicClick: '/v1/public/affiliates/:code/clicks',
} as const;

export const affiliateSummarySchema = z.object({
  id: z.string(),
  code: z.string(),
  link: z.string(),
  accountEmail: z.string(),
  createdAt: z.string(),
  clicks: z.number().int(),
  signUps: z.number().int(),
  pendingCents: z.number().int(),
  balanceCents: z.number().int(),
  paidCents: z.number().int(),
  openPayouts: z.number().int(),
});

const decided = {
  id: z.string(),
  amountCents: z.number().int(),
  rejectionReason: z.string().nullable(),
  decidedAt: z.string().nullable(),
  decidedByEmail: z.string().nullable(),
  paidAt: z.string().nullable(),
};

export const commissionSchema = z.object({
  ...decided,
  origin: z.literal('sign_up'),
  createdAt: z.string(),
  state: z.enum(['pending', 'approved', 'rejected', 'paid']),
});

export const payoutSchema = z.object({
  ...decided,
  requestedAt: z.string(),
  state: z.enum(['requested', 'approved', 'rejected', 'paid']),
  externalReference: z.string().nullable(),
});

export const affiliateDetailSchema = affiliateSummarySchema.extend({
  commissions: z.array(commissionSchema),
  payouts: z.array(payoutSchema),
});

export const affiliateListSchema = z.object({
  affiliates: z.array(affiliateSummarySchema),
  /** Commission per sign-up in cents; 0 means sign-ups create none. */
  commissionCents: z.number().int().nonnegative(),
});

export const commissionSettingSchema = z.object({
  commissionCents: z.number().int().min(0).max(100_000),
});

export const ownCommissionSchema = z.object({
  id: z.string(),
  amountCents: z.number().int(),
  createdAt: z.string(),
  state: z.enum(['pending', 'approved', 'rejected', 'paid']),
  rejectionReason: z.string().nullable(),
});

export const ownPayoutSchema = z.object({
  id: z.string(),
  amountCents: z.number().int(),
  requestedAt: z.string(),
  state: z.enum(['requested', 'approved', 'rejected', 'paid']),
  rejectionReason: z.string().nullable(),
  paidAt: z.string().nullable(),
});

export const ownAffiliateSchema = z.object({
  affiliate: z.object({
    code: z.string(),
    link: z.string(),
    createdAt: z.string(),
    clicks: z.number().int(),
    signUps: z.number().int(),
    pendingCents: z.number().int(),
    availableCents: z.number().int(),
    paidCents: z.number().int(),
    commissions: z.array(ownCommissionSchema),
    payouts: z.array(ownPayoutSchema),
  }).nullable(),
});

export const activateAffiliateSchema = z.object({ code: z.string().max(64) });

export const payoutRequestSchema = z.object({ amountCents: z.number().int() });

const paidAt = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const commissionDecisionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve') }),
  z.object({ action: z.literal('reject'), reason: z.string().max(500) }),
  z.object({ action: z.literal('pay'), paidAt }),
]);

export const payoutDecisionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve') }),
  z.object({ action: z.literal('reject'), reason: z.string().max(500) }),
  z.object({ action: z.literal('pay'), paidAt, externalReference: z.string().max(120) }),
]);

export type AffiliateSummaryView = z.infer<typeof affiliateSummarySchema>;
export type AffiliateDetailView = z.infer<typeof affiliateDetailSchema>;
export type CommissionView = z.infer<typeof commissionSchema>;
export type PayoutView = z.infer<typeof payoutSchema>;
export type CommissionDecisionInput = z.infer<typeof commissionDecisionSchema>;
export type PayoutDecisionInput = z.infer<typeof payoutDecisionSchema>;
export type AffiliateListView = z.infer<typeof affiliateListSchema>;
export type OwnAffiliateView = z.infer<typeof ownAffiliateSchema>['affiliate'];
