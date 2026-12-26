import { z } from 'zod';
import { adminSignInResponseSchema } from './admin-auth';
import {
  assessmentViewSchema, checkInSchema, measurementSaveSchema, mealSlots, planMealInputSchema,
} from './nutrition';
import {
  grantPeriods, grantReadSchema, grantSchema, grantSections, grantSectionSchema,
  professionalRegistrationSchema,
} from './nutrition-grant';

/** The professional account and the access a member gives it (021, delivery 3). */
export const professionalPaths = {
  signUp: '/v1/professional/sign-up',
  passwordLink: '/v1/professional/password-link',
  password: '/v1/professional/password',
  signIn: '/v1/professional/auth/sign-in',
  enroll: '/v1/professional/auth/enroll',
  device: '/v1/professional/auth/device',
  signOut: '/v1/professional/auth/sign-out',
  me: '/v1/professional/me',
  registration: '/v1/professional/registration',
  removal: '/v1/professional/account/removal',
  invitations: '/v1/professional/invitations',
  people: '/v1/professional/people',
  pending: '/v1/professional/pending',
  section: '/v1/professional/people/:id/:section',
  writeDiary: '/v1/professional/people/:id/diary',
  writeRecord: '/v1/professional/people/:id/record',
  writeAssessment: '/v1/professional/people/:id/assessment',
  writePlan: '/v1/professional/people/:id/plan',
  writeBody: '/v1/professional/people/:id/body',
  memberGrants: '/v1/app/nutrition/professionals',
  memberGrant: '/v1/app/nutrition/professionals/:id',
  memberGrantConfirmation: '/v1/app/nutrition/professionals/:id/confirmation',
  memberGrantPeriod: '/v1/app/nutrition/professionals/:id/period',
  memberGrantSections: '/v1/app/nutrition/professionals/:id/sections',
  memberReads: '/v1/app/nutrition/professional-reads',
  adminProfessionals: '/v1/admin/professionals',
  adminDecision: '/v1/admin/professionals/:id/decision',
  adminSecondFactor: '/v1/admin/professionals/:id/second-factor',
  request: '/v1/app/professional/request',
  adminInvitations: '/v1/admin/professional-invitations',
  adminInvitationResend: '/v1/admin/professional-invitations/resend',
  adminInvitationRevoke: '/v1/admin/professional-invitations/revoke',
} as const;

export const professionalStatuses = ['pending', 'approved', 'refused', 'suspended'] as const;

export const professionalStatusSchema = z.enum(professionalStatuses);

const localDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const moment = z.iso.datetime();
const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const professionalPlanWriteSchema = planMealInputSchema;

export type ProfessionalPlanWrite = z.infer<typeof professionalPlanWriteSchema>;
export type ProfessionalBodyWrite = z.infer<typeof professionalBodyWriteSchema>;

export const professionalBodyWriteSchema = z.object({
  localDay,
  weightKg: z.number().positive().max(500).optional(),
  measurement: measurementSaveSchema.optional(),
}).refine(
  (body) => body.weightKg !== undefined || body.measurement !== undefined,
  { message: 'weight or measurement required' },
);

export const professionalSignUpSchema = professionalRegistrationSchema.extend({
  email: z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u),
});

export const professionalEmailSchema = professionalSignUpSchema.pick({ email: true });

export const professionalPasswordSchema = z.object({
  token: z.string().min(1).max(256), password: z.string().max(1024),
});

export const professionalRemovalSchema = z.object({ password: z.string().min(1).max(1024) });

export const professionalSignInResponseSchema = adminSignInResponseSchema;

export const professionalDeviceSchema = z.object({
  csrfToken: z.string().nullable(),
});

export const professionalMeSchema = professionalRegistrationSchema.extend({
  email: z.string(),
  status: professionalStatusSchema,
  reason: z.string().nullable(),
});

const sectionList = z.array(grantSectionSchema).max(grantSections.length)
  .refine((sections) => new Set(sections).size === sections.length);

/** Strict: no field can name another member (021/FR-027). */
export const grantInviteSchema = z.strictObject({
  sections: sectionList.min(1), periodDays: z.literal(grantPeriods),
});

export const grantSectionsInputSchema = z.strictObject({ sections: sectionList });
export const grantPeriodInputSchema = z.strictObject({ periodDays: z.literal(grantPeriods) });

export const grantListSchema = z.object({ grants: z.array(grantSchema) });
export const grantInvitationSchema = z.object({ token: z.string(), grant: grantSchema });

export const grantReadListSchema = z.object({ reads: z.array(grantReadSchema) });

export const grantTokenSchema = z.object({ token: z.string().min(1).max(256) });

export const grantedPersonSchema = z.object({
  id: z.string(), name: z.string(), sections: z.array(grantSectionSchema), expiresAt: moment,
});
export const grantedPeopleSchema = z.object({ people: z.array(grantedPersonSchema) });

/** Name only: a waiting grant opens no health section (028/FR-008). */
export const waitingAccessSchema = z.object({
  id: z.string(), name: z.string(),
});
export const waitingAccessListSchema = z.object({ pending: z.array(waitingAccessSchema) });

const amount = z.number().nullable();

export const grantedSectionViewSchema = z.object({
  person: grantedPersonSchema,
  today: localDay,
  from: localDay,
  to: localDay,
  content: z.discriminatedUnion('section', [
    z.object({
      section: z.literal('diary'),
      days: z.array(z.object({
        localDay,
        target: z.object({
          calories: z.number(), protein: z.number(), carbohydrate: z.number(), fat: z.number(),
        }).nullable(),
        entries: z.array(z.object({
          foodName: z.string().nullable(),
          grams: z.number(),
          mealSlot: z.enum(mealSlots).nullable(),
          eatenAt: z.string().nullable(),
          nutrients: z.object({
            calories: amount, protein: amount, carbohydrate: amount, fat: amount,
          }),
        })),
      })),
    }),
    z.object({
      section: z.literal('body'),
      weights: z.array(z.object({ localDay, weightKg: z.number() })),
      measurements: z.array(z.object({
        localDay, values: z.record(z.string(), amount), manualBodyFatPercent: amount,
      })),
    }),
    z.object({
      section: z.literal('plan'),
      days: z.array(z.object({
        localDay,
        meals: z.array(z.object({
          mealSlot: z.enum(mealSlots),
          outcome: z.enum(['eaten', 'replaced']).nullable(),
          items: z.array(z.object({ foodName: z.string(), grams: z.number() })),
        })),
      })),
    }),
    z.object({ section: z.literal('record'), checkIns: z.array(checkInSchema) }),
    z.object({ section: z.literal('assessment'), assessment: assessmentViewSchema.nullable() }),
  ]),
});

export const professionalListingSchema = professionalMeSchema.extend({
  id: z.string(),
  secondFactor: z.boolean(),
  createdAt: moment,
  decidedAt: moment.nullable(),
  decidedBy: z.string().nullable(),
});
export const professionalListSchema = z.object({
  professionals: z.array(professionalListingSchema),
});

const reason = trimmed(10, 500);

/**
 * An approval names the registration the operator checked, so one corrected meanwhile is not
 * approved unseen. A refusal and a suspension need a reason (021/FR-021).
 */
export const professionalDecisionSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('approved'), checked: professionalRegistrationSchema }),
  z.object({ status: z.literal('refused'), reason }),
  z.object({ status: z.literal('suspended'), reason }),
]);
export const secondFactorResetSchema = z.object({ reason });

export type GrantSectionValue = z.infer<typeof grantSectionSchema>;
export type GrantPeriodValue = (typeof grantPeriods)[number];
export type GrantView = z.infer<typeof grantSchema>;
export type GrantInviteInput = z.infer<typeof grantInviteSchema>;
export type GrantReadView = z.infer<typeof grantReadSchema>;
export type GrantedPersonView = z.infer<typeof grantedPersonSchema>;
export type WaitingAccessView = z.infer<typeof waitingAccessSchema>;
export type GrantedSectionResponse = z.infer<typeof grantedSectionViewSchema>;
export type ProfessionalStatusValue = z.infer<typeof professionalStatusSchema>;
export type ProfessionalRegistrationInput = z.infer<typeof professionalRegistrationSchema>;
export type ProfessionalMe = z.infer<typeof professionalMeSchema>;
export type ProfessionalListingView = z.infer<typeof professionalListingSchema>;
export type ProfessionalDecisionInput = z.infer<typeof professionalDecisionSchema>;
